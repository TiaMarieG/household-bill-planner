from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    """Application settings read from environment variables or the repo-root .env file."""

    model_config = SettingsConfigDict(env_file=REPO_ROOT_ENV, extra="ignore")

    app_env: str = "development"
    database_url: str
    test_database_url: str | None = None
    cors_origins: str = "http://localhost:5173"
    household_timezone: str | None = None
    session_days: int = 30

    @property
    def cookie_secure(self) -> bool:
        """Send the sign-in cookie over HTTPS only, except in local development (plain http://localhost)."""
        return self.app_env != "development"

    @field_validator("household_timezone")
    @classmethod
    def _known_timezone(cls, value: str | None) -> str | None:
        """Treat a blank value as unset and reject names the time zone database doesn't know."""
        if value is None or not value.strip():
            return None
        try:
            ZoneInfo(value.strip())
        except (ZoneInfoNotFoundError, ValueError) as error:
            raise ValueError(
                f"HOUSEHOLD_TIMEZONE {value!r} is not a known time zone; use a name like America/Los_Angeles"
            ) from error
        return value.strip()

    @property
    def cors_origin_list(self) -> list[str]:
        """Split the comma-separated CORS_ORIGINS value into a list."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return a single cached Settings instance for the whole app."""
    return Settings()
