import os
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from cryptography.fernet import Fernet
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.schema import CreateSchema, DropSchema

from app.features.auth.service import AuthService
from app.features.tasks.models import Base
from app.settings import Settings


@dataclass
class AuthClock:
    now: datetime = datetime(2026, 1, 1, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now


@pytest.fixture
def auth_clock() -> AuthClock:
    return AuthClock()


@pytest.fixture
def account_db(monkeypatch: pytest.MonkeyPatch) -> Iterator[sessionmaker[Session]]:
    test_url = os.getenv("TEST_DATABASE_URL")
    if test_url is None:
        pytest.skip("Define TEST_DATABASE_URL para comprobar el acceso en PostgreSQL.")
    monkeypatch.setenv("DATABASE_URL", test_url)
    url = Settings().postgres_url()
    schema = f"movio_auth_{uuid4().hex}"
    engine = create_engine(url, hide_parameters=True)
    with engine.begin() as connection:
        connection.execute(CreateSchema(schema))
    isolated_engine = create_engine(
        url.update_query_dict({"options": f"-csearch_path={schema}"}),
        hide_parameters=True,
    )
    try:
        Base.metadata.create_all(isolated_engine)
        yield sessionmaker(isolated_engine)
    finally:
        isolated_engine.dispose()
        with engine.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        engine.dispose()


@pytest.fixture
def auth_service(
    account_db: sessionmaker[Session], auth_clock: AuthClock
) -> AuthService:
    return AuthService(
        account_db,
        Settings(app_origin="https://movio.example.com"),
        Fernet(Fernet.generate_key()),
        auth_clock,
    )
