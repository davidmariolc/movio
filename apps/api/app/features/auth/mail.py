import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta
from email.message import EmailMessage
from smtplib import SMTP, SMTPRecipientsRefused, SMTPResponseException
from uuid import UUID, uuid4

import httpx
from cryptography.fernet import InvalidToken
from sqlalchemy import delete, or_, select

from app.features.auth.models import Account, MailJob, Quota, VerificationToken
from app.features.auth.service import RECOVERY_PURPOSE, VERIFY_PURPOSE, AuthService

LOGGER = logging.getLogger(__name__)
EMAIL_CONTENT = {
    VERIFY_PURPOSE: (
        "Verifica tu correo de Movio",
        "/verificar-correo",
        "Confirma tu dirección de correo para usar Movio.",
        "24 horas",
    ),
    RECOVERY_PURPOSE: (
        "Restablece tu contraseña de Movio",
        "/restablecer-contrasena",
        "Abre este enlace para elegir una contraseña nueva.",
        "30 minutos",
    ),
}
NETWORK_TIMEOUT = 10
LEASE = timedelta(minutes=2)


class DeliveryError(Exception):
    def __init__(self, *, retryable: bool) -> None:
        super().__init__("Falló el envío del correo.")
        self.retryable = retryable


@dataclass(frozen=True)
class Delivery:
    id: UUID
    lease_id: UUID
    recipient: str
    token: str
    purpose: str


class AccountMailer:
    def __init__(
        self,
        auth: AuthService,
        deliver: Callable[[UUID, str, str, str], None],
        origin: str,
    ) -> None:
        self.auth = auth
        self.deliver = deliver
        self.origin = origin

    @staticmethod
    def _finish(job: MailJob, status: str) -> None:
        job.status = status
        job.lease_id = None
        job.lease_until = None
        if status != "pending":
            job.payload = None

    def _reserve(self) -> tuple[bool, Delivery | None]:
        now = self.auth.clock()
        with self.auth.db.begin() as session:
            row = session.execute(
                select(MailJob, VerificationToken, Account)
                .join(
                    VerificationToken, MailJob.token_digest == VerificationToken.digest
                )
                .join(Account, VerificationToken.user_id == Account.id)
                .where(
                    MailJob.status == "pending",
                    MailJob.next_attempt_at <= now,
                    or_(MailJob.lease_until.is_(None), MailJob.lease_until <= now),
                )
                .order_by(MailJob.next_attempt_at, MailJob.id)
                .limit(1)
                .with_for_update(of=MailJob, skip_locked=True)
            ).first()
            if row is None:
                return False, None
            job, email_token, account = row
            if (
                job.payload is None
                or email_token.expires_at <= now
                or email_token.consumed_at is not None
                or email_token.purpose not in EMAIL_CONTENT
                or (
                    email_token.purpose == VERIFY_PURPOSE
                    and account.verified_at is not None
                )
            ):
                self._finish(job, "discarded")
                return True, None
            try:
                token = self.auth.cipher.decrypt(job.payload).decode()
            except (InvalidToken, UnicodeError):
                self._finish(job, "failed")
                LOGGER.warning("No se pudo abrir el trabajo de correo %s.", job.id)
                return True, None
            lease_id = uuid4()
            job.lease_id = lease_id
            job.lease_until = now + LEASE
            job.attempts += 1
            return True, Delivery(
                job.id, lease_id, account.email, token, email_token.purpose
            )

    def process_one(self) -> bool:
        found, delivery = self._reserve()
        if delivery is None:
            return found

        subject, path, instructions, lifetime = EMAIL_CONTENT[delivery.purpose]
        link = f"{self.origin}{path}#token={delivery.token}"
        body = (
            f"{instructions}\n\n"
            f"{link}\n\n"
            f"El enlace dura {lifetime} y solo se puede usar una vez. "
            "Si no solicitaste este correo, ignóralo."
        )
        status = "sent"
        try:
            self.deliver(delivery.id, delivery.recipient, subject, body)
        except DeliveryError as error:
            status = "pending" if error.retryable else "failed"

        with self.auth.db.begin() as session:
            job = session.scalar(
                select(MailJob)
                .where(MailJob.id == delivery.id, MailJob.lease_id == delivery.lease_id)
                .with_for_update()
            )
            if job is None:
                return True
            if status == "pending":
                email_token = session.get_one(VerificationToken, job.token_digest)
                retry_at = self.auth.clock() + timedelta(
                    seconds=15 * 2 ** min(job.attempts - 1, 6)
                )
                job.next_attempt_at = min(email_token.expires_at, retry_at)
            self._finish(job, status)
        LOGGER.info("Trabajo de correo %s: %s.", delivery.id, status)
        return True

    def purge_expired_quotas(self) -> None:
        with self.auth.db.begin() as session:
            session.execute(delete(Quota).where(Quota.expires_at <= self.auth.clock()))


class SmtpTransport:
    def __init__(self, host: str, port: int, sender: str) -> None:
        self.host = host
        self.port = port
        self.sender = sender

    def __call__(self, job_id: UUID, recipient: str, subject: str, body: str) -> None:
        message = EmailMessage()
        message["From"] = self.sender
        message["To"] = recipient
        message["Subject"] = subject
        message["Message-ID"] = f"<{job_id}@mail.movio>"
        message.set_content(body)
        try:
            with SMTP(self.host, self.port, timeout=NETWORK_TIMEOUT) as client:
                client.send_message(message)
        except SMTPRecipientsRefused as error:
            raise DeliveryError(
                retryable=any(
                    400 <= code < 500 for code, _ in error.recipients.values()
                )
            ) from None
        except SMTPResponseException as error:
            raise DeliveryError(retryable=400 <= error.smtp_code < 500) from None
        except OSError:
            raise DeliveryError(retryable=True) from None


class ResendTransport:
    def __init__(self, client: httpx.Client, api_key: str, sender: str) -> None:
        self.client = client
        self.api_key = api_key
        self.sender = sender

    def __call__(self, job_id: UUID, recipient: str, subject: str, body: str) -> None:
        try:
            response = self.client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {self.api_key}",
                    "Idempotency-Key": str(job_id),
                },
                json={
                    "from": self.sender,
                    "to": [recipient],
                    "subject": subject,
                    "text": body,
                },
                timeout=NETWORK_TIMEOUT,
            )
        except httpx.RequestError:
            raise DeliveryError(retryable=True) from None
        if not response.is_success:
            raise DeliveryError(
                retryable=response.status_code == 429 or response.status_code >= 500
            )
