from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from app.config import get_settings


def today_in(zone: str | None, now: datetime | None = None) -> date:
    """The calendar date in an IANA time zone at a given moment (default now); None means this computer's zone."""
    if zone is None:
        return (now.astimezone() if now else datetime.now()).date()
    return (now or datetime.now(UTC)).astimezone(ZoneInfo(zone)).date()


def get_today() -> date:
    """Today's date in the household's time zone; a FastAPI dependency so tests can pin it to a fixed day."""
    return today_in(get_settings().household_timezone)
