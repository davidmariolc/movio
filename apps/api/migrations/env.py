from alembic import context
from sqlalchemy import create_engine, pool

from app.features.tasks.models import Base
from app.settings import Settings

metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=Settings().postgres_url(), target_metadata=metadata, literal_binds=True
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    engine = create_engine(Settings().postgres_url(), poolclass=pool.NullPool)

    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=metadata)

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
