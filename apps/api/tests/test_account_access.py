from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from secrets import token_urlsafe
from uuid import UUID

import pytest
from conftest import AuthClock
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.features.auth.models import (
    Account,
    LoginSession,
    MailJob,
    Quota,
    VerificationToken,
)
from app.features.auth.service import (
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
    auth_clock.now += SESSION_IDLE_TIMEOUT - timedelta(seconds=1)
    assert client.get(f"{AUTH}/session").status_code == 204
    with auth_service.db.begin() as session:
        assert (
            session.get_one(LoginSession, digest(token)).last_activity_at
            == auth_clock.now
        )
    auth_clock.now += SESSION_IDLE_TIMEOUT
    assert client.get(f"{AUTH}/session").status_code == 401

    auth_clock.now = now + SESSION_LIFETIME
    with auth_service.db.begin() as session:
        session.get_one(LoginSession, digest(token)).last_activity_at = auth_clock.now
    assert client.get(f"{AUTH}/session").status_code == 401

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
