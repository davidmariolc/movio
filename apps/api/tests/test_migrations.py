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


def test_initial_migration_is_reversible(monkeypatch: pytest.MonkeyPatch) -> None:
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
        command.upgrade(config, "head")
        command.current(config)
        assert head in output.getvalue()
        command.upgrade(config, "head")
        assert inspect(engine).get_table_names(schema=schema) == ["alembic_version"]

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
