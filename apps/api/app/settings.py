from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import ArgumentError

PROJECT_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=PROJECT_ROOT / ".env", extra="ignore")

    database_url: SecretStr | None = None
    web_dist: Path | None = None
    app_origin: str | None = None
    email_queue_key: SecretStr | None = None
    mail_transport: Literal["mailpit", "resend"] | None = None
    mail_from: str | None = None
    mailpit_host: str = "127.0.0.1"
    mailpit_port: int = 1025
    resend_api_key: SecretStr | None = None
    login_email_ip_limit: Annotated[int, Field(gt=0)] = 5
    login_ip_limit: Annotated[int, Field(gt=0)] = 30
    verification_email_limit: Annotated[int, Field(gt=0)] = 3
    verification_ip_limit: Annotated[int, Field(gt=0)] = 20
    recovery_email_limit: Annotated[int, Field(gt=0)] = 3
    recovery_ip_limit: Annotated[int, Field(gt=0)] = 20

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
