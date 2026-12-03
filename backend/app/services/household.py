from sqlalchemy.orm import Session

from app.models import HouseholdSettings


class SettingsNotConfigured(Exception):
    """Raised when household settings are needed but have not been saved yet."""


def get_settings(session: Session) -> HouseholdSettings:
    """The household settings row, or SettingsNotConfigured if it does not exist yet."""
    settings = session.get(HouseholdSettings, 1)
    if settings is None:
        raise SettingsNotConfigured
    return settings

