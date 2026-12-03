from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from secrets import token_urlsafe
from uuid import UUID, uuid4

from cryptography.fernet import Fernet
from pwdlib import PasswordHash
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, sessionmaker

from app.features.auth.models import (
    Account,
    LoginSession,
    MailJob,
    Quota,
    VerificationToken,
)
from app.settings import Settings

TOKEN_LIFETIME = timedelta(hours=24)
RECOVERY_LIFETIME = timedelta(minutes=30)
SESSION_LIFETIME = timedelta(days=30)
SESSION_IDLE_TIMEOUT = timedelta(days=7)
VERIFY_PURPOSE = "verify_email"
RECOVERY_PURPOSE = "reset_password"


class AuthError(Exception):
    def __init__(
        self, status: int, code: str, message: str, retry_after: int | None = None
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.retry_after = retry_after


def digest(value: str) -> str:
    return sha256(value.encode()).hexdigest()


def utc_now() -> datetime:
    return datetime.now(UTC)


def unauthorized() -> AuthError:
    return AuthError(401, "session_required", "Inicia sesión para continuar.")


def invalid_link(code: str = "invalid_verification_link") -> AuthError:
    return AuthError(
        400,
        code,
        "Este enlace no es válido o ya no está disponible.",
    )


class AuthService:
    def __init__(
        self,
        db: sessionmaker[Session],
        settings: Settings,
        cipher: Fernet,
        clock: Callable[[], datetime] = utc_now,
    ) -> None:
        self.db = db
        self.settings = settings
        self.cipher = cipher
        self.clock = clock
        self.passwords = PasswordHash.recommended()
        self.reference_hash = self.passwords.hash(token_urlsafe(32))

    def _quota(self, email_key: str, ip: str, policy: str = "verification") -> None:
        now = self.clock()
        seconds = 900 if policy == "login" else 3600
        start = datetime.fromtimestamp(int(now.timestamp()) // seconds * seconds, UTC)
        end = start + timedelta(seconds=seconds)
        if policy == "login":
            limits = (
                ("login_ip", ip, self.settings.login_ip_limit),
                (
                    "login_email_ip",
                    f"{email_key}\n{ip}",
                    self.settings.login_email_ip_limit,
                ),
            )
        elif policy == "recovery":
            limits = (
                ("recovery_ip", ip, self.settings.recovery_ip_limit),
                ("recovery_email", email_key, self.settings.recovery_email_limit),
            )
        else:
            limits = (
                ("verification_ip", ip, self.settings.verification_ip_limit),
                (
                    "verification_email",
                    email_key,
                    self.settings.verification_email_limit,
                ),
            )

        exceeded = False
        with self.db.begin() as session:
            for policy, subject, limit in limits:
                result = session.scalar(
                    insert(Quota)
                    .values(
                        policy=policy,
                        subject=digest(subject),
                        window_start=start,
                        expires_at=end,
                        hits=1,
                    )
                    .on_conflict_do_update(
                        index_elements=[
                            Quota.policy,
                            Quota.subject,
                            Quota.window_start,
                        ],
                        set_={"hits": Quota.hits + 1},
                        where=Quota.hits < limit,
                    )
                    .returning(Quota.hits)
                )
                if result is None:
                    exceeded = True
                    break
        if exceeded:
            raise AuthError(
                429,
                "rate_limited",
                "Has realizado demasiados intentos. Inténtalo más tarde.",
                max(1, seconds - int((now - start).total_seconds())),
            )

    def _enqueue_verification(self, session: Session, user_id: UUID) -> None:
        self._enqueue_email(session, user_id, VERIFY_PURPOSE, TOKEN_LIFETIME)

    def _enqueue_email(
        self, session: Session, user_id: UUID, purpose: str, lifetime: timedelta
    ) -> None:
        token = token_urlsafe(32)
        token_digest = digest(token)
        now = self.clock()
        session.add(
            VerificationToken(
                digest=token_digest,
                user_id=user_id,
                purpose=purpose,
                expires_at=now + lifetime,
            )
        )
        session.flush()
        session.add(
            MailJob(
                id=uuid4(),
                token_digest=token_digest,
                payload=self.cipher.encrypt(token.encode()),
                status="pending",
                attempts=0,
                next_attempt_at=now,
            )
        )

    def register(self, email: str, password: str, ip: str) -> None:
        email_key = email.casefold()
        self._quota(email_key, ip)
        password_hash = self.passwords.hash(password)
        with self.db.begin() as session:
            user_id = session.scalar(
                insert(Account)
                .values(
                    id=uuid4(),
                    email=email,
                    email_key=email_key,
                    password_hash=password_hash,
                )
                .on_conflict_do_nothing(index_elements=[Account.email_key])
                .returning(Account.id)
            )
            if user_id is not None:
                self._enqueue_verification(session, user_id)

    def resend(self, email: str, ip: str) -> None:
        email_key = email.casefold()
        self._quota(email_key, ip)
        with self.db.begin() as session:
            account = session.scalar(
                select(Account).where(Account.email_key == email_key).with_for_update()
            )
            if account is not None and account.verified_at is None:
                self._enqueue_verification(session, account.id)

    def confirm(self, token: str) -> None:
        token_digest = digest(token)
        with self.db.begin() as session:
            owner = (
                select(VerificationToken.user_id)
                .where(VerificationToken.digest == token_digest)
                .scalar_subquery()
            )
            account = session.scalar(
                select(Account).where(Account.id == owner).with_for_update()
            )
            verification = session.get(VerificationToken, token_digest)
            now = self.clock()
            if (
                account is None
                or account.verified_at is not None
                or verification is None
                or verification.purpose != VERIFY_PURPOSE
                or verification.consumed_at is not None
                or verification.expires_at <= now
            ):
                raise invalid_link()

            account.verified_at = now
            session.execute(
                update(VerificationToken)
                .where(
                    VerificationToken.user_id == account.id,
                    VerificationToken.purpose == VERIFY_PURPOSE,
                    VerificationToken.consumed_at.is_(None),
                )
                .values(consumed_at=now)
            )

    def request_recovery(self, email: str, ip: str) -> None:
        email_key = email.casefold()
        self._quota(email_key, ip, "recovery")
        with self.db.begin() as session:
            user_id = session.scalar(
                select(Account.id).where(Account.email_key == email_key)
            )
            if user_id is not None:
                self._enqueue_email(
                    session, user_id, RECOVERY_PURPOSE, RECOVERY_LIFETIME
                )

    def reset_password(self, token: str, password: str) -> None:
        token_digest = digest(token)
        with self.db.begin() as session:
            owner = (
                select(VerificationToken.user_id)
                .where(
                    VerificationToken.digest == token_digest,
                    VerificationToken.purpose == RECOVERY_PURPOSE,
                )
                .scalar_subquery()
            )
            account = session.scalar(
                select(Account).where(Account.id == owner).with_for_update()
            )
            recovery = session.get(VerificationToken, token_digest)
            now = self.clock()
            if (
                account is None
                or recovery is None
                or recovery.consumed_at is not None
                or recovery.expires_at <= now
            ):
                raise invalid_link("invalid_recovery_link")
            account.password_hash = self.passwords.hash(password)
            recovery.consumed_at = now
            session.execute(
                update(LoginSession)
                .where(
                    LoginSession.user_id == account.id,
                    LoginSession.revoked_at.is_(None),
                )
                .values(revoked_at=now)
            )

    def login(self, email: str, password: str, ip: str) -> str:
        email_key = email.casefold()
        self._quota(email_key, ip, "login")
        with self.db.begin() as session:
            credentials = session.execute(
                select(Account.id, Account.password_hash).where(
                    Account.email_key == email_key
                )
            ).one_or_none()
            password_hash = (
                credentials.password_hash if credentials else self.reference_hash
            )
            matches = self.passwords.verify(password, password_hash)
            account = None
            if matches and credentials is not None:
                account = session.scalar(
                    select(Account)
                    .where(Account.id == credentials.id)
                    .with_for_update()
                )
            if account is None or account.password_hash != password_hash:
                raise AuthError(
                    401,
                    "invalid_credentials",
                    "El correo o la contraseña son incorrectos.",
                )
            if account.verified_at is None:
                raise AuthError(
                    403,
                    "verification_required",
                    "Verifica tu correo antes de iniciar sesión.",
                )
            token = token_urlsafe(32)
            now = self.clock()
            session.add(
                LoginSession(
                    digest=digest(token),
                    user_id=account.id,
                    created_at=now,
                    last_activity_at=now,
                )
            )
            return token

    def require_verified_session(
        self, token: str | None, *, record_activity: bool = False
    ) -> UUID:
        if not token or len(token) != 43:
            raise unauthorized()
        now = self.clock()
        valid_session = (
            LoginSession.digest == digest(token),
            LoginSession.revoked_at.is_(None),
            LoginSession.created_at > now - SESSION_LIFETIME,
            LoginSession.last_activity_at > now - SESSION_IDLE_TIMEOUT,
            LoginSession.user_id.in_(
                select(Account.id).where(Account.verified_at.is_not(None))
            ),
        )
        with self.db.begin() as session:
            if record_activity:
                user_id = session.scalar(
                    update(LoginSession)
                    .where(*valid_session)
                    .values(
                        last_activity_at=func.greatest(
                            LoginSession.last_activity_at, now
                        )
                    )
                    .returning(LoginSession.user_id)
                )
            else:
                user_id = session.scalar(
                    select(LoginSession.user_id).where(*valid_session)
                )
            if user_id is None:
                raise unauthorized()
            return user_id

    def logout(self, token: str | None) -> None:
        if not token or len(token) != 43:
            return
        with self.db.begin() as session:
            session.execute(
                update(LoginSession)
                .where(
                    LoginSession.digest == digest(token),
                    LoginSession.revoked_at.is_(None),
                )
                .values(revoked_at=self.clock())
            )
