import os
from io import StringIO
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import DataError, IntegrityError
from sqlalchemy.schema import CreateSchema, DropSchema

from app.settings import Settings


def test_account_migration_is_reversible(monkeypatch: pytest.MonkeyPatch) -> None:
    test_url = os.getenv("TEST_DATABASE_URL")
    if test_url is None:
        pytest.skip(
            "Define TEST_DATABASE_URL para verificar la migración en PostgreSQL."
        )

    monkeypatch.setenv("DATABASE_URL", test_url)
    url = Settings().postgres_url()
    engine = create_engine(url)
    schema = f"movio_test_{uuid4().hex}"

    with engine.begin() as connection:
        connection.execute(CreateSchema(schema))

    try:
        isolated_url = url.update_query_dict({"options": f"-csearch_path={schema}"})
        monkeypatch.setenv(
            "DATABASE_URL", isolated_url.render_as_string(hide_password=False)
        )
        output = StringIO()
        config = Config(
            Path(__file__).resolve().parents[1] / "alembic.ini", stdout=output
        )
        head = "20261202_01"
        previous = "20261201_01"
        command.upgrade(config, previous)
        assert inspect(engine).get_table_names(schema=schema) == ["alembic_version"]
        command.upgrade(config, head)
        command.current(config)
        assert head in output.getvalue()
        command.upgrade(config, head)
        inspector = inspect(engine)
        assert set(inspector.get_table_names(schema=schema)) == {
            "alembic_version",
            "users",
            "email_tokens",
            "sessions",
            "email_jobs",
            "rate_limits",
        }
        assert [
            constraint["column_names"]
            for constraint in inspector.get_unique_constraints("users", schema=schema)
        ] == [["email_key"]]
        for table, columns in (
            ("email_tokens", ["user_id"]),
            ("sessions", ["user_id"]),
            ("email_jobs", ["status", "next_attempt_at"]),
            ("rate_limits", ["expires_at"]),
        ):
            assert columns in [
                index["column_names"]
                for index in inspector.get_indexes(table, schema=schema)
            ]
        command.downgrade(config, previous)
        assert inspect(engine).get_table_names(schema=schema) == ["alembic_version"]
        command.upgrade(config, head)

        command.downgrade(config, "base")
        with engine.connect() as connection:
            context = MigrationContext.configure(
                connection, opts={"version_table_schema": schema}
            )
            assert context.get_current_revision() is None
    finally:
        with engine.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        engine.dispose()


@pytest.mark.parametrize("existing_account_schema", [False, True])
def test_task_migration_preserves_accounts_and_enforces_invariants(
    monkeypatch: pytest.MonkeyPatch, existing_account_schema: bool
) -> None:
    test_url = os.getenv("TEST_DATABASE_URL")
    if test_url is None:
        pytest.skip("Define TEST_DATABASE_URL para verificar la migración de tareas.")

    monkeypatch.setenv("DATABASE_URL", test_url)
    url = Settings().postgres_url()
    schema = f"movio_tasks_{uuid4().hex}"
    admin = create_engine(url)
    with admin.begin() as connection:
        connection.execute(CreateSchema(schema))
    isolated_url = url.update_query_dict({"options": f"-csearch_path={schema}"})
    monkeypatch.setenv(
        "DATABASE_URL", isolated_url.render_as_string(hide_password=False)
    )
    engine = create_engine(isolated_url)
    config = Config(Path(__file__).resolve().parents[1] / "alembic.ini")
    owner = uuid4()
    task_id = uuid4()
    insert_task = text(
        "INSERT INTO tasks (id, user_id, title, description, status, position) "
        "VALUES (:id, :owner, :title, :description, :status, :position)"
    )
    account_revision = "20261202_01"
    try:
        command.upgrade(config, account_revision if existing_account_schema else "head")
        with engine.begin() as connection:
            connection.execute(
                text(
                    "INSERT INTO users (id, email, email_key, password_hash) "
                    "VALUES (:id, :email, :email, 'hash')"
                ),
                {"id": owner, "email": "sintetica@example.com"},
            )
        command.upgrade(config, "head")
        valid = dict(
            id=task_id,
            owner=owner,
            title="Tarea",
            description=None,
            status="pending",
            position=0,
        )
        with engine.begin() as connection:
            connection.execute(insert_task, valid)
            connection.execute(
                text(
                    "INSERT INTO task_creation_requests "
                    "(user_id, key, fingerprint, task_id) "
                    "VALUES (:owner, 'intento', 'huella', :task_id)"
                ),
                {"owner": owner, "task_id": task_id},
            )
        for invalid in (
            {},
            {"owner": uuid4()},
            {"title": ""},
            {"title": "a" * 101},
            {"description": "a" * 1001},
            {"status": "otro"},
            {"position": -1},
        ):
            with (
                pytest.raises((IntegrityError, DataError)),
                engine.begin() as connection,
            ):
                connection.execute(insert_task, valid | {"id": uuid4()} | invalid)

        with engine.begin() as connection:
            connection.execute(text("SET CONSTRAINTS task_order DEFERRED"))
            connection.execute(insert_task, valid | {"id": uuid4()})
            connection.execute(text("DELETE FROM tasks"))
            assert (
                connection.scalar(text("SELECT task_id FROM task_creation_requests"))
                == task_id
            )

        command.downgrade(config, account_revision)
        assert not inspect(engine).has_table("tasks")
        assert not inspect(engine).has_table("task_creation_requests")
        with engine.connect() as connection:
            assert connection.scalar(text("SELECT id FROM users")) == owner
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        admin.dispose()
