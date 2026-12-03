import json
import logging
from datetime import timedelta
from uuid import UUID, uuid4

import httpx
import pytest
from conftest import AuthClock
from sqlalchemy import select

from app.features.auth.mail import AccountMailer, DeliveryError, ResendTransport
from app.features.auth.models import MailJob
from app.features.auth.service import TOKEN_LIFETIME, AuthService

ORIGIN = "https://movio.example.com"
EMAIL = "persona@example.com"


def test_mail_retries_with_a_stable_id_and_removes_encrypted_payload(
    auth_service: AuthService,
    auth_clock: AuthClock,
    caplog: pytest.LogCaptureFixture,
) -> None:
    messages: list[tuple[UUID, str, str, str]] = []

    def deliver(job_id: UUID, recipient: str, subject: str, body: str) -> None:
        messages.append((job_id, recipient, subject, body))
        if len(messages) == 1:
            raise DeliveryError(retryable=True)

    caplog.set_level(logging.INFO)
    auth_service.register(EMAIL, "contraseña para la prueba", "127.0.0.1")
    worker = AccountMailer(auth_service, deliver, ORIGIN)
    assert worker.process_one()
    assert not worker.process_one()
    auth_clock.now += timedelta(seconds=15)
    assert worker.process_one()
    assert messages[0] == messages[1]
    _, recipient, subject, body = messages[0]
    assert subject == "Verifica tu correo de Movio"
    assert recipient == EMAIL
    prefix = f"{ORIGIN}/verificar-correo#token="
    token = body.split(prefix)[1].split()[0]
    assert token not in caplog.text
    assert EMAIL not in caplog.text
    with auth_service.db() as session:
        job = session.scalars(select(MailJob)).one()
        assert job.status == "sent"
        assert job.attempts == 2
        assert job.payload is None
    auth_service.confirm(token)


def test_mail_recovers_expired_lease_and_suppresses_permanent_failure(
    auth_service: AuthService,
    auth_clock: AuthClock,
) -> None:
    deliveries: list[UUID] = []

    def deliver(job_id: UUID, _recipient: str, _subject: str, _body: str) -> None:
        deliveries.append(job_id)
        if len(deliveries) == 1:
            raise RuntimeError("Interrupción sintética")
        raise DeliveryError(retryable=False)

    auth_service.register(EMAIL, "contraseña para la prueba", "127.0.0.1")
    worker = AccountMailer(auth_service, deliver, ORIGIN)
    with pytest.raises(RuntimeError, match="Interrupción sintética"):
        worker.process_one()
    restarted_worker = AccountMailer(auth_service, deliver, ORIGIN)
    assert not restarted_worker.process_one()
    auth_clock.now += timedelta(minutes=2)
    assert restarted_worker.process_one()
    assert len(deliveries) == 2
    assert deliveries[0] == deliveries[1]
    assert not restarted_worker.process_one()
    with auth_service.db() as session:
        job = session.scalars(select(MailJob)).one()
        assert job.status == "failed"
        assert job.payload is None


def test_mail_discards_expired_and_verified_jobs(
    auth_service: AuthService,
    auth_clock: AuthClock,
) -> None:
    def deliver(_job_id: UUID, _recipient: str, _subject: str, _body: str) -> None:
        pytest.fail("El correo se debe descartar.")

    auth_service.register(EMAIL, "contraseña para la prueba", "127.0.0.1")
    mailer = AccountMailer(auth_service, deliver, ORIGIN)
    with auth_service.db() as session:
        payload = session.scalars(select(MailJob.payload)).one()
        assert payload is not None
    auth_service.confirm(auth_service.cipher.decrypt(payload).decode())
    assert mailer.process_one()
    auth_service.register("otra@example.com", "contraseña para la prueba", "127.0.0.1")
    auth_clock.now += TOKEN_LIFETIME
    assert mailer.process_one()
    assert not mailer.process_one()
    with auth_service.db() as session:
        jobs = session.scalars(select(MailJob)).all()
        assert len(jobs) == 2
        assert all(job.status == "discarded" and job.payload is None for job in jobs)


@pytest.mark.parametrize(
    ("status", "retryable"), [(200, None), (429, True), (503, True), (422, False)]
)
def test_resend_transport_uses_expected_contract(
    status: int,
    retryable: bool | None,
) -> None:
    job_id = uuid4()

    def handle(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "https://api.resend.com/emails"
        assert request.method == "POST"
        assert request.headers["idempotency-key"] == str(job_id)
        assert request.headers["authorization"] == "Bearer synthetic-key"
        assert json.loads(request.content) == {
            "from": "movio@example.com",
            "to": [EMAIL],
            "subject": "Verifica tu correo de Movio",
            "text": "Mensaje sintético",
        }
        return httpx.Response(status)

    with httpx.Client(transport=httpx.MockTransport(handle)) as client:
        deliver = ResendTransport(client, "synthetic-key", "movio@example.com")
        if retryable is None:
            deliver(job_id, EMAIL, "Verifica tu correo de Movio", "Mensaje sintético")
        else:
            with pytest.raises(DeliveryError) as failed:
                deliver(
                    job_id, EMAIL, "Verifica tu correo de Movio", "Mensaje sintético"
                )
            assert failed.value.retryable is retryable


@pytest.mark.parametrize("verified", [True, False])
def test_recovery_mail_retries_and_discards_at_expiry(
    auth_service: AuthService,
    auth_clock: AuthClock,
    caplog: pytest.LogCaptureFixture,
    verified: bool,
) -> None:
    auth_service.register(EMAIL, "contraseña para la prueba", "127.0.0.1")
    auth_service.request_recovery(EMAIL, "127.0.0.1")
    messages: list[tuple[UUID, str, str, str]] = []

    def deliver(job_id: UUID, recipient: str, subject: str, body: str) -> None:
        if subject == "Restablece tu contraseña de Movio":
            messages.append((job_id, recipient, subject, body))
            if len(messages) == 1:
                raise DeliveryError(retryable=True)
        elif verified:
            token = body.split("#token=")[1].split()[0]
            auth_service.confirm(token)

    caplog.set_level(logging.INFO)
    worker = AccountMailer(auth_service, deliver, ORIGIN)
    assert worker.process_one()
    assert worker.process_one()
    auth_clock.now += timedelta(seconds=15)
    assert worker.process_one()
    assert messages[0] == messages[1]
    _, recipient, _, body = messages[0]
    assert recipient == EMAIL
    assert "30 minutos" in body
    assert f"{ORIGIN}/restablecer-contrasena#token=" in body
    assert body.split("#token=")[1].split()[0] not in caplog.text
    auth_service.request_recovery(EMAIL, "127.0.0.1")
    auth_clock.now += timedelta(minutes=30)
    assert worker.process_one()
    assert len(messages) == 2
    with auth_service.db() as session:
        jobs = session.scalars(select(MailJob)).all()
        assert sorted(job.status for job in jobs) == ["discarded", "sent", "sent"]
        assert all(job.payload is None for job in jobs)
