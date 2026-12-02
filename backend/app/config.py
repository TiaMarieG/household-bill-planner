from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import ValidationError, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
PLAIN_POSTGRES_SCHEMES = ("postgres://", "postgresql://")


class Settings(BaseSettings):
    """Application settings read from environment variables or the repo-root .env file."""

    model_config = SettingsConfigDict(env_file=REPO_ROOT_ENV, extra="ignore")

    app_env: str = "development"
    database_url: str
    test_database_url: str | None = None
    cors_origins: str = "http://localhost:5173"
    household_timezone: str | None = None
    session_days: int = 30
    serverless: bool = False
    demo_mode: bool = False

    @field_validator("database_url", "test_database_url")
    @classmethod
    def _use_psycopg_driver(cls, value: str | None) -> str | None:
        """Accept plain postgres:// URLs, as Neon and Vercel provide them, by naming the psycopg driver."""
        for scheme in PLAIN_POSTGRES_SCHEMES:
            if value and value.startswith(scheme):
                return "postgresql+psycopg://" + value.removeprefix(scheme)
        return value

    @model_validator(mode="after")
    def _no_demo_in_production(self) -> "Settings":
        """Refuse to start the private site with the password-free demo sign-in switched on."""
        if self.demo_mode and self.app_env == "production":
            raise ValueError("DEMO_MODE must be off when APP_ENV is production; the demo site uses APP_ENV=demo")
        return self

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


class ConfigurationError(RuntimeError):
    """A missing or invalid setting, described without echoing any values (which may include passwords)."""


def load_settings(**values) -> Settings:
    """Read settings, turning validation errors into one message per variable that never repeats the input."""
    try:
        return Settings(**values)
    except ValidationError as error:
        problems = []
        for item in error.errors():
            name = "_".join(str(part) for part in item["loc"]).upper() or "Settings"
            problems.append(f"  {name}: {item['msg'].removeprefix('Value error, ')}")
        raise ConfigurationError("Fix these environment variables:\n" + "\n".join(problems)) from None


@lru_cache
def get_settings() -> Settings:
    """Return a single cached Settings instance for the whole app."""
    return load_settings()
