from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from secrets import token_urlsafe
from threading import Event
from uuid import UUID

import pytest
from conftest import AuthClock
from fastapi.testclient import TestClient
from sqlalchemy import event, func, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.features.auth.models import (
    Account,
    LoginSession,
    MailJob,
    Quota,
    VerificationToken,
)
from app.features.auth.service import (
    RECOVERY_PURPOSE,
    SESSION_IDLE_TIMEOUT,
    SESSION_LIFETIME,
    AuthError,
    AuthService,
    digest,
)
from app.main import create_app
from app.settings import Settings

ORIGIN = "https://movio.example.com"
AUTH = "/api/v1/auth"
PASSWORD = "  Contraseña sintética 🔒 "


@pytest.fixture
def client(auth_service: AuthService) -> TestClient:
    return TestClient(
        create_app(auth=auth_service), base_url=ORIGIN, headers={"Origin": ORIGIN}
    )


def registration(
    email: str = "persona@example.com", password: str = PASSWORD
) -> dict[str, str]:
    return {"email": email, "password": password, "password_confirmation": password}


def queued_tokens(auth: AuthService) -> list[str]:
    with auth.db() as session:
        jobs = session.scalars(select(MailJob).order_by(MailJob.next_attempt_at)).all()
        return [
            auth.cipher.decrypt(job.payload).decode() for job in jobs if job.payload
        ]


def test_base_without_auth_configuration_has_health_and_rejects_auth() -> None:
    with TestClient(create_app(settings=Settings(app_origin=None))) as client:
        assert client.get("/api/v1/health").status_code == 200
        session = client.get(f"{AUTH}/session")
        assert session.status_code == 503
        assert session.headers["cache-control"] == "no-store"


def test_auth_openapi_documents_validation_and_retry() -> None:
    schema = create_app().openapi()
    registration_path = schema["paths"][f"{AUTH}/register"]["post"]
    errors = registration_path["responses"]
    assert errors["422"]["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/ValidationNotice"
    }
    assert errors["429"]["headers"]["Retry-After"]["schema"]["type"] == "integer"
    paths = schema["paths"]
    assert "sin registrar actividad" in paths[f"{AUTH}/session"]["get"]["description"]
    assert {"204", "401", "403"} <= paths[f"{AUTH}/session/activity"]["post"][
        "responses"
    ].keys()
    assert {"204", "403"} <= paths[f"{AUTH}/logout"]["post"]["responses"].keys()
    recovery = paths[f"{AUTH}/password-recovery/request"]["post"]["responses"]
    assert {"202", "422", "429"} <= recovery.keys()
    assert recovery["429"]["headers"]["Retry-After"]["schema"]["type"] == "integer"
    assert {"204", "400", "422"} <= paths[f"{AUTH}/password-recovery/confirm"]["post"][
        "responses"
    ].keys()
    assert schema["components"]["schemas"]["RecoveryInput"]["properties"]["token"][
        "writeOnly"
    ]
    assert schema["components"]["schemas"]["RegistrationInput"]["properties"][
        "password"
    ]["writeOnly"]


@pytest.mark.parametrize(
    ("length", "status"), [(14, 422), (15, 202), (128, 202), (129, 422)]
)
def test_registration_counts_unicode_characters(
    client: TestClient,
    auth_service: AuthService,
    length: int,
    status: int,
) -> None:
    password = "🔐" * length
    response = client.post(f"{AUTH}/register", json=registration(password=password))
    assert response.status_code == status
    assert password not in response.text
    with auth_service.db() as session:
        account = session.scalar(select(Account))
        if status == 202:
            assert account is not None
            assert account.password_hash.startswith("$argon2id$")
            assert auth_service.passwords.verify(password, account.password_hash)
        else:
            assert account is None
            assert "password" in response.json()["fields"]


def test_invalid_data_is_reported_without_echoing_input(client: TestClient) -> None:
    response = client.post(
        f"{AUTH}/register",
        json={
            "email": "correo inválido",
            "password": PASSWORD,
            "password_confirmation": PASSWORD.strip(),
        },
    )
    assert response.status_code == 422
    assert set(response.json()["fields"]) == {"email", "password_confirmation"}
    assert PASSWORD.strip() not in response.text
    assert "correo inválido" not in response.text
    malformed = client.post(
        f"{AUTH}/register",
        content='{"password":"sample"',
        headers={"Content-Type": "application/json"},
    )
    assert malformed.status_code == 422
    assert "sample" not in malformed.text


def test_concurrent_registration_has_one_account_and_one_encrypted_job(
    client: TestClient,
    auth_service: AuthService,
) -> None:
    def register(email: str):
        return client.post(f"{AUTH}/register", json=registration(email))

    with ThreadPoolExecutor(max_workers=2) as workers:
        responses = list(
            workers.map(register, ["Persona@EXAMPLE.COM", "pErSoNa@example.com"])
        )
    assert [response.status_code for response in responses] == [202, 202]
    assert responses[0].json() == responses[1].json()
    with auth_service.db() as session:
        account = session.scalars(select(Account)).one()
        token = session.scalars(select(VerificationToken)).one()
        job = session.scalars(select(MailJob)).one()
        assert account.email_key == "persona@example.com"
        assert account.verified_at is None
        assert job.payload is not None
        secret = auth_service.cipher.decrypt(job.payload).decode()
        assert secret.encode() not in job.payload
        assert token.digest == job.token_digest == digest(secret)


def test_registration_rolls_back_when_scheduling_fails(
    auth_service: AuthService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    enqueue = auth_service._enqueue_verification

    def fail(session: Session, user_id: UUID) -> None:
        enqueue(session, user_id)
        raise RuntimeError("Fallo sintético")

    monkeypatch.setattr(auth_service, "_enqueue_verification", fail)
    with pytest.raises(RuntimeError, match="Fallo sintético"):
        auth_service.register("persona@example.com", PASSWORD, "127.0.0.1")
    with auth_service.db() as session:
        for model in (Account, VerificationToken, MailJob):
            assert session.scalar(select(func.count()).select_from(model)) == 0


def test_verification_uses_first_valid_link_and_resend_is_neutral(
    client: TestClient,
    auth_service: AuthService,
    auth_clock: AuthClock,
) -> None:
    email = "persona@example.com"
    registered = client.post(f"{AUTH}/register", json=registration(email))
    auth_clock.now += timedelta(minutes=1)
    resends = [
        client.post(f"{AUTH}/verification/resend", json={"email": recipient})
        for recipient in (email, "desconocido@example.com")
    ]
    old, new = queued_tokens(auth_service)
    auth_clock.now += timedelta(hours=24, minutes=-1, seconds=-1)
    with ThreadPoolExecutor(max_workers=2) as workers:
        results = list(
            workers.map(
                lambda _: (
                    client.post(
                        f"{AUTH}/verification/confirm", json={"token": old}
                    ).status_code
                ),
                range(2),
            )
        )
    assert sorted(results) == [204, 400]
    assert (
        client.post(f"{AUTH}/verification/confirm", json={"token": new}).status_code
        == 400
    )
    resends.append(client.post(f"{AUTH}/verification/resend", json={"email": email}))
    assert all(
        response.status_code == 202 and response.json() == registered.json()
        for response in resends
    )
    assert len(queued_tokens(auth_service)) == 2


def test_verification_expires_at_24_hours(
    client: TestClient,
    auth_service: AuthService,
    auth_clock: AuthClock,
) -> None:
    client.post(f"{AUTH}/register", json=registration())
    (token,) = queued_tokens(auth_service)
    auth_clock.now += timedelta(hours=24)
    expired = client.post(f"{AUTH}/verification/confirm", json={"token": token})
    unknown = client.post(
        f"{AUTH}/verification/confirm", json={"token": token_urlsafe(32)}
    )
    assert expired.status_code == unknown.status_code == 400
    assert expired.json() == unknown.json()


def test_verification_limits_are_atomic_shared_and_renewed(
    client: TestClient,
    auth_service: AuthService,
    auth_clock: AuthClock,
) -> None:
    assert client.post(f"{AUTH}/register", json=registration()).status_code == 202
    with ThreadPoolExecutor(max_workers=5) as workers:
        results = list(
            workers.map(
                lambda _: client.post(
                    f"{AUTH}/verification/resend", json={"email": "persona@example.com"}
                ),
                range(5),
            )
        )
    assert sorted(response.status_code for response in results) == [
        202,
        202,
        429,
        429,
        429,
    ]
    assert {
        response.headers["retry-after"]
        for response in results
        if response.status_code == 429
    } == {"3600"}
    assert len(queued_tokens(auth_service)) == 3
    auth_service.settings.verification_ip_limit = 6
    limited = client.post(
        f"{AUTH}/verification/resend", json={"email": "otra@example.com"}
    )
    assert limited.status_code == 429
    auth_clock.now += timedelta(hours=1)
    assert (
        client.post(
            f"{AUTH}/verification/resend", json={"email": "persona@example.com"}
        ).status_code
        == 202
    )
    with auth_service.db() as session:
        assert sorted(session.scalars(select(Quota.hits))) == [1, 1, 3, 6]


def test_login_origin_credentials_cookie_and_session(
    client: TestClient,
    auth_service: AuthService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email = "persona@example.com"
    login = {"email": email, "password": PASSWORD}
    assert (
        client.post(
            f"{AUTH}/register",
            json=registration(),
            headers={"Origin": "https://otro.example.com"},
        ).status_code
        == 403
    )
    assert client.post(f"{AUTH}/register", json=registration()).status_code == 202
    checked_hashes: list[str] = []
    verify = auth_service.passwords.verify

    def record_verify(password: str, stored: str) -> bool:
        checked_hashes.append(stored)
        return verify(password, stored)

    monkeypatch.setattr(auth_service.passwords, "verify", record_verify)
    wrong = client.post(f"{AUTH}/login", json={**login, "password": PASSWORD.strip()})
    unknown = client.post(f"{AUTH}/login", json={**login, "email": "otra@example.com"})
    assert checked_hashes[-1] == auth_service.reference_hash != checked_hashes[0]
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    blocked = client.post(f"{AUTH}/login", json=login)
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "verification_required"
    assert "set-cookie" not in blocked.headers
    assert client.get(f"{AUTH}/session").status_code == 401
    (token,) = queued_tokens(auth_service)
    assert (
        client.post(f"{AUTH}/verification/confirm", json={"token": token}).status_code
        == 204
    )
    authenticated = client.post(f"{AUTH}/login", json=login)
    assert authenticated.status_code == 204
    raw_token = client.cookies.get("movio_session")
    assert raw_token is not None
    attributes = authenticated.headers["set-cookie"].lower()
    assert all(
        attr in attributes
        for attr in ("httponly", "secure", "samesite=lax", "path=/", "max-age=2592000")
    )
    check = client.get(f"{AUTH}/session")
    assert check.status_code == 204
    assert check.headers["cache-control"] == "no-store"
    with auth_service.db() as session:
        assert session.scalars(select(LoginSession.digest)).one() == digest(raw_token)


def test_login_limit_counts_unknown_accounts_and_resets(
    client: TestClient,
    auth_service: AuthService,
    auth_clock: AuthClock,
) -> None:
    auth_service.settings.login_email_ip_limit = 2
    auth_service.settings.login_ip_limit = 3
    for email in ("persona@example.com", "PERSONA@example.com"):
        assert (
            client.post(
                f"{AUTH}/login", json={"email": email, "password": PASSWORD}
            ).status_code
            == 401
        )
    blocked = client.post(
        f"{AUTH}/login", json={"email": "persona@example.com", "password": PASSWORD}
    )
    assert blocked.status_code == 429
    assert blocked.headers["retry-after"] == "900"
    assert (
        client.post(
            f"{AUTH}/login", json={"email": "otra@example.com", "password": PASSWORD}
        ).status_code
        == 429
    )
    auth_clock.now += timedelta(minutes=15)
    assert (
        client.post(
            f"{AUTH}/login", json={"email": "persona@example.com", "password": PASSWORD}
        ).status_code
        == 401
    )


def test_session_checks_absolute_idle_revoked_and_pending(
    client: TestClient,
    auth_service: AuthService,
    auth_clock: AuthClock,
) -> None:
    auth_service.register("persona@example.com", PASSWORD, "127.0.0.1")
    auth_service.confirm(queued_tokens(auth_service)[0])
    token = auth_service.login("persona@example.com", PASSWORD, "127.0.0.1")
    client.cookies.set("movio_session", token_urlsafe(32))
    assert client.get(f"{AUTH}/session").status_code == 401
    client.cookies.set("movio_session", token)
    now = auth_clock.now
    auth_clock.now += SESSION_IDLE_TIMEOUT - timedelta(microseconds=1)
    assert client.get(f"{AUTH}/session").status_code == 204
    with auth_service.db.begin() as session:
        assert session.get_one(LoginSession, digest(token)).last_activity_at == now
    assert client.post(f"{AUTH}/session/activity").status_code == 204
    with auth_service.db() as session:
        assert (
            session.get_one(LoginSession, digest(token)).last_activity_at
            == auth_clock.now
        )
    auth_clock.now += SESSION_IDLE_TIMEOUT
    assert client.get(f"{AUTH}/session").status_code == 401

    auth_clock.now = now + SESSION_LIFETIME - timedelta(microseconds=1)
    with auth_service.db.begin() as session:
        session.get_one(LoginSession, digest(token)).last_activity_at = auth_clock.now
    assert client.post(f"{AUTH}/session/activity").status_code == 204
    auth_clock.now += timedelta(microseconds=1)
    assert client.get(f"{AUTH}/session").status_code == 401
    assert client.post(f"{AUTH}/session/activity").status_code == 401

    auth_clock.now = now
    with auth_service.db.begin() as session:
        record = session.get_one(LoginSession, digest(token))
        record.last_activity_at = now
        record.revoked_at = now
    revoked = client.get(f"{AUTH}/session")
    assert revoked.status_code == 401
    assert revoked.headers["cache-control"] == "no-store"
    with auth_service.db.begin() as session:
        session.get_one(LoginSession, digest(token)).revoked_at = None
        session.execute(update(Account).values(verified_at=None))
    with pytest.raises(AuthError) as pending:
        auth_service.require_verified_session(token)
    assert pending.value.status == 401


RECOVERY = f"{AUTH}/password-recovery"
NEW_PASSWORD = "Contraseña nueva para pruebas"
TEST_EMAIL = "persona@example.com"
TEST_IP = "127.0.0.1"


def create_verified_account(auth: AuthService, email: str = TEST_EMAIL) -> None:
    auth.register(email, PASSWORD, TEST_IP)
    with auth.db() as session:
        payload = session.scalars(
            select(MailJob.payload)
            .join(VerificationToken, VerificationToken.digest == MailJob.token_digest)
            .join(Account, Account.id == VerificationToken.user_id)
            .where(Account.email_key == email.casefold())
        ).one()
        assert payload is not None
        token = auth.cipher.decrypt(payload).decode()
    auth.confirm(token)


def recovery_token(auth: AuthService) -> str:
    with auth.db() as session:
        payload = session.scalars(
            select(MailJob.payload)
            .join(VerificationToken, VerificationToken.digest == MailJob.token_digest)
            .where(VerificationToken.purpose == RECOVERY_PURPOSE)
            .order_by(MailJob.next_attempt_at.desc())
        ).first()
        assert payload is not None
        return auth.cipher.decrypt(payload).decode()


def reset_payload(token: str) -> dict[str, str]:
    return {
        "token": token,
        "password": NEW_PASSWORD,
        "password_confirmation": NEW_PASSWORD,
    }


def test_logout_revokes_only_current_session(
    client: TestClient, auth_service: AuthService
) -> None:
    create_verified_account(auth_service)
    first = auth_service.login(TEST_EMAIL, PASSWORD, TEST_IP)
    second = auth_service.login(TEST_EMAIL, PASSWORD, TEST_IP)
    client.cookies.set("movio_session", first, domain="movio.example.com")
    denied = client.post(
        f"{AUTH}/logout", headers={"Origin": "https://ajeno.example.com"}
    )
    assert denied.status_code == 403
    assert auth_service.require_verified_session(first)
    result = client.post(f"{AUTH}/logout")
    assert result.status_code == 204
    assert result.headers["cache-control"] == "no-store"
    assert all(
        attr in result.headers["set-cookie"].lower()
        for attr in ("max-age=0", "path=/", "secure", "httponly", "samesite=lax")
    )
    assert client.post(f"{AUTH}/logout").status_code == 204
    client.cookies.set("movio_session", first, domain="movio.example.com")
    assert client.get(f"{AUTH}/session").status_code == 401
    assert auth_service.require_verified_session(second)


def test_recovery_is_neutral_and_limited_independently(
    client: TestClient, auth_service: AuthService, auth_clock: AuthClock
) -> None:
    auth_service.settings.recovery_email_limit = 1
    auth_service.settings.recovery_ip_limit = 4
    auth_service.register(TEST_EMAIL, PASSWORD, TEST_IP)
    known = client.post(f"{RECOVERY}/request", json={"email": TEST_EMAIL})
    unknown = client.post(
        f"{RECOVERY}/request", json={"email": "desconocido@example.com"}
    )
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    for email in (TEST_EMAIL.upper(), "DESCONOCIDO@example.com", "otra@example.com"):
        blocked = client.post(f"{RECOVERY}/request", json={"email": email})
        assert blocked.status_code == 429
        assert blocked.headers["retry-after"] == "3600"
    with auth_service.db() as session:
        assert session.scalar(select(func.count()).select_from(MailJob)) == 2
    assert (
        client.post(
            f"{AUTH}/verification/resend", json={"email": TEST_EMAIL}
        ).status_code
        == 202
    )
    assert (
        client.post(
            f"{AUTH}/login", json={"email": TEST_EMAIL, "password": PASSWORD}
        ).status_code
        == 403
    )
    auth_clock.now += timedelta(hours=1)
    assert (
        client.post(f"{RECOVERY}/request", json={"email": TEST_EMAIL}).status_code
        == 202
    )


@pytest.mark.parametrize(
    "elapsed, expected",
    [(timedelta(minutes=30, microseconds=-1), 204), (timedelta(minutes=30), 400)],
)
def test_recovery_expiration_and_purpose(
    client: TestClient,
    auth_service: AuthService,
    auth_clock: AuthClock,
    elapsed: timedelta,
    expected: int,
) -> None:
    auth_service.register(TEST_EMAIL, PASSWORD, TEST_IP)
    (verification,) = queued_tokens(auth_service)
    auth_service.request_recovery(TEST_EMAIL, TEST_IP)
    token = recovery_token(auth_service)
    assert (
        client.post(f"{RECOVERY}/confirm", json=reset_payload(verification)).status_code
        == 400
    )
    assert (
        client.post(f"{AUTH}/verification/confirm", json={"token": token}).status_code
        == 400
    )
    invalid = client.post(
        f"{RECOVERY}/confirm",
        json={**reset_payload(token), "password_confirmation": PASSWORD},
    )
    assert invalid.status_code == 422
    assert all(secret not in invalid.text for secret in (PASSWORD, NEW_PASSWORD, token))
    auth_clock.now += elapsed
    assert (
        client.post(f"{RECOVERY}/confirm", json=reset_payload(token)).status_code
        == expected
    )
    assert (
        client.post(f"{RECOVERY}/confirm", json=reset_payload(token)).status_code == 400
    )
    current_password = NEW_PASSWORD if expected == 204 else PASSWORD
    assert (
        client.post(
            f"{AUTH}/login", json={"email": TEST_EMAIL, "password": current_password}
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"{AUTH}/verification/confirm", json={"token": verification}
        ).status_code
        == 204
    )


def test_recovery_rolls_back_after_a_flushed_write(
    client: TestClient,
    auth_service: AuthService,
    caplog: pytest.LogCaptureFixture,
) -> None:
    create_verified_account(auth_service)
    first = auth_service.login(TEST_EMAIL, PASSWORD, TEST_IP)
    auth_service.request_recovery(TEST_EMAIL, TEST_IP)
    token = recovery_token(auth_service)

    def fail_commit(session: Session) -> None:
        session.flush()
        raise SQLAlchemyError("Fallo de persistencia sintético")

    event.listen(auth_service.db, "before_commit", fail_commit)
    try:
        failed = client.post(f"{RECOVERY}/confirm", json=reset_payload(token))
        assert failed.status_code == 503
    finally:
        event.remove(auth_service.db, "before_commit", fail_commit)
    assert all(
        secret not in caplog.text + failed.text
        for secret in (token, first, NEW_PASSWORD)
    )
    assert auth_service.require_verified_session(first)
    assert auth_service.login(TEST_EMAIL, PASSWORD, TEST_IP)
    assert (
        client.post(f"{RECOVERY}/confirm", json=reset_payload(token)).status_code == 204
    )
    with pytest.raises(AuthError, match="Inicia sesión"):
        auth_service.require_verified_session(first)


def test_recovery_serializes_confirmation_and_login(
    client: TestClient, auth_service: AuthService, monkeypatch: pytest.MonkeyPatch
) -> None:
    create_verified_account(auth_service)
    first = auth_service.login(TEST_EMAIL, PASSWORD, TEST_IP)
    second = auth_service.login(TEST_EMAIL, PASSWORD, TEST_IP)
    other_email = "otra@example.com"
    create_verified_account(auth_service, other_email)
    other = auth_service.login(other_email, PASSWORD, TEST_IP)
    auth_service.request_recovery(TEST_EMAIL, TEST_IP)
    token = recovery_token(auth_service)
    verified_old_hash = Event()
    reset_done = Event()
    verify = auth_service.passwords.verify

    def gated_verify(password: str, stored: str) -> bool:
        matches = verify(password, stored)
        if password == PASSWORD and matches:
            verified_old_hash.set()
            assert reset_done.wait(timeout=10)
        return matches

    monkeypatch.setattr(auth_service.passwords, "verify", gated_verify)
    with ThreadPoolExecutor(max_workers=3) as pool:
        login = pool.submit(auth_service.login, TEST_EMAIL, PASSWORD, TEST_IP)
        try:
            assert verified_old_hash.wait(timeout=10)
            requests = [
                pool.submit(
                    client.post, f"{RECOVERY}/confirm", json=reset_payload(token)
                )
                for _ in range(2)
            ]
            assert sorted(
                request.result(timeout=10).status_code for request in requests
            ) == [204, 400]
        finally:
            reset_done.set()
        with pytest.raises(AuthError, match="incorrectos"):
            login.result(timeout=10)
    for previous in (first, second):
        with pytest.raises(AuthError, match="Inicia sesión"):
            auth_service.require_verified_session(previous)
    assert auth_service.require_verified_session(other)
    assert auth_service.login(TEST_EMAIL, NEW_PASSWORD, TEST_IP)
