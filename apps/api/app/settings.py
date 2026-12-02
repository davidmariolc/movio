from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import ArgumentError

PROJECT_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=PROJECT_ROOT / ".env", extra="ignore")

    database_url: SecretStr | None = None
    web_dist: Path | None = None

    def postgres_url(self) -> URL:
        if self.database_url is None:
            raise ValueError("Configura DATABASE_URL para conectarte a PostgreSQL.")

        try:
            url = make_url(self.database_url.get_secret_value())
        except (ArgumentError, ValueError):
            raise ValueError(
                "DATABASE_URL debe ser una URL válida de PostgreSQL."
            ) from None

        if (
            url.drivername not in {"postgres", "postgresql", "postgresql+psycopg"}
            or not url.database
        ):
            raise ValueError("DATABASE_URL debe indicar una base de datos PostgreSQL.")

        return url.set(drivername="postgresql+psycopg")
