from datetime import UTC, date, datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from app.clock import today_in
from app.config import ConfigurationError, Settings, load_settings

EVENING_IN_SEATTLE = datetime(2026, 12, 3, 3, 30, tzinfo=UTC)


def settings(**values) -> Settings:
    return Settings(_env_file=None, database_url="postgresql+psycopg://unused", **values)


def test_household_zone_decides_the_date_not_utc():
    assert today_in("America/Los_Angeles", EVENING_IN_SEATTLE) == date(2026, 12, 2)
    assert today_in("Pacific/Auckland", EVENING_IN_SEATTLE) == date(2026, 12, 3)


def test_daylight_saving_shifts_the_cutoff():
    assert today_in("America/Los_Angeles", datetime(2026, 7, 2, 6, 59, tzinfo=UTC)) == date(2026, 7, 1)
    assert today_in("America/Los_Angeles", datetime(2026, 7, 2, 7, 0, tzinfo=UTC)) == date(2026, 7, 2)


def test_no_zone_uses_this_computers_zone():
    moment = datetime(2026, 12, 3, 3, 30, tzinfo=timezone(timedelta(hours=-8)))
    assert today_in(None, moment) == moment.astimezone().date()


def test_blank_zone_means_unset():
    assert settings(household_timezone="  ").household_timezone is None


def test_zone_name_is_trimmed():
    assert settings(household_timezone=" America/Chicago ").household_timezone == "America/Chicago"


@pytest.mark.parametrize("name", ["Pacific Time", "Mars/Olympus_Mons", "../etc/passwd"])
def test_unknown_zone_is_rejected_with_a_hint(name):
    with pytest.raises(ValidationError, match="use a name like America/Los_Angeles"):
        settings(household_timezone=name)


SECRET_URL = "postgres://planner:hunter2-secret@ep-x-pooler.neon.tech/db"


def test_missing_database_url_names_the_variable(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)

    with pytest.raises(ConfigurationError, match="DATABASE_URL: Field required"):
        load_settings(_env_file=None)


@pytest.mark.parametrize(
    ("values", "expected"),
    [
        ({"app_env": "production", "demo_mode": True}, "DEMO_MODE must be off when APP_ENV is production"),
        ({"household_timezone": "Nowhere/Land"}, "HOUSEHOLD_TIMEZONE: HOUSEHOLD_TIMEZONE 'Nowhere/Land' is not"),
        ({"session_days": "thirty"}, "SESSION_DAYS: Input should be a valid integer"),
    ],
)
def test_configuration_errors_never_repeat_the_connection_string(values, expected):
    with pytest.raises(ConfigurationError) as raised:
        load_settings(_env_file=None, database_url=SECRET_URL, **values)

    message = str(raised.value)
    assert expected in message
    assert "hunter2-secret" not in message
    assert raised.value.__cause__ is None and raised.value.__suppress_context__
