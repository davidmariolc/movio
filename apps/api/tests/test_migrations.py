import os
from io import StringIO
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect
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
        head = ScriptDirectory.from_config(config).get_current_head()
        assert head is not None
        previous_revision = ScriptDirectory.from_config(config).get_revision(head)
        assert previous_revision is not None
        previous = previous_revision.down_revision
        assert isinstance(previous, str)
        command.upgrade(config, previous)
        assert inspect(engine).get_table_names(schema=schema) == ["alembic_version"]
        command.upgrade(config, "head")
        command.current(config)
        assert head in output.getvalue()
        command.upgrade(config, "head")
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
        command.upgrade(config, "head")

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
