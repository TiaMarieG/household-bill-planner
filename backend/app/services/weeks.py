from datetime import date

from sqlalchemy.orm import Session

from app.errors import Invalid
from app.models import Earner, HouseholdSettings
from app.schemas import HouseholdSettingsWrite, SavingsAmounts
from app.services import savings
from app.services.earners import get_earner


class InvalidWeeks(Invalid):
    """Raised when the budget weeks can't follow the chosen person."""


def save_settings(
    session: Session, data: HouseholdSettingsWrite, today: date, savings_amounts: SavingsAmounts = "per_transfer"
) -> HouseholdSettings:
    """Start budget weeks on a person's payday or on a payday of your own, keeping savings transfers on it."""
    settings = session.get(HouseholdSettings, 1) or HouseholdSettings(id=1)
    if data.follows_earner_id is not None:
        earner = get_earner(session, data.follows_earner_id)
        if not earner.is_active:
            raise InvalidWeeks(f"{earner.name} is archived, so the weeks can't follow their payday")
        _apply(session, settings, earner, earner.anchor_payday, earner.weeks_per_period, today, savings_amounts)
    else:
        _apply(session, settings, None, data.budget_anchor_payday, data.budget_weeks_per_period, today, savings_amounts)
    return settings


def person_changed(session: Session, earner: Earner, today: date, savings_amounts: SavingsAmounts = "per_transfer") -> None:
    """Keep the weeks on the payday of the person they follow after that person is added, changed or archived.

    The first person added starts the weeks when there are none yet. Archiving the followed person keeps the
    weeks where they are but stops following, so nothing moves without someone choosing it.
    """
    settings = session.get(HouseholdSettings, 1)
    if settings is None:
        if earner.is_active:
            _apply(session, HouseholdSettings(id=1), earner, earner.anchor_payday, earner.weeks_per_period, today, savings_amounts)
        return
    if settings.follows_earner_id != earner.id:
        return
    if not earner.is_active:
        settings.follows_earner_id = None
        session.commit()
        return
    _apply(session, settings, earner, earner.anchor_payday, earner.weeks_per_period, today, savings_amounts)


def _apply(
    session: Session,
    settings: HouseholdSettings,
    earner: Earner | None,
    anchor: date,
    weeks: int,
    today: date,
    savings_amounts: SavingsAmounts,
) -> None:
    """Store the payday cycle, rescale savings transfers if asked and the spacing changed, then move transfers onto it."""
    old_weeks = settings.budget_weeks_per_period
    settings.budget_anchor_payday = anchor
    settings.budget_weeks_per_period = weeks
    settings.follows_earner_id = earner.id if earner is not None else None
    session.add(settings)
    if savings_amounts == "per_month" and old_weeks is not None and old_weeks != weeks:
        savings.rescale_transfers(session, old_weeks, weeks, today)
    session.commit()
    savings.follow_payday(session, today)
    session.refresh(settings)
