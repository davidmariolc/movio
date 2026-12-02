from pathlib import Path

import pytest
from pydantic_settings import SettingsConfigDict

from app.settings import Settings


def test_environment_overrides_dotenv(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    dotenv = tmp_path / ".env"
    dotenv.write_text("DATABASE_URL=postgresql://localhost/archivo\n", encoding="utf-8")
    monkeypatch.delenv("DATABASE_URL", raising=False)

    class LocalSettings(Settings):
        model_config = SettingsConfigDict(env_file=dotenv)

    assert LocalSettings().postgres_url().database == "archivo"

    monkeypatch.setenv("DATABASE_URL", "postgresql://localhost/proceso")
    url = LocalSettings().postgres_url()
    assert url.database == "proceso"
    assert url.drivername == "postgresql+psycopg"


def test_invalid_url_error_excludes_input(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "credencial-no-valida")

    with pytest.raises(
        ValueError, match=r"^DATABASE_URL debe ser una URL válida de PostgreSQL\.$"
    ):
        Settings().postgres_url()
