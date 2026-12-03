from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.clock import get_today
from app.db import get_session
from app.schemas import HouseholdSettingsRead, HouseholdSettingsWrite, SavingsAmounts
from app.services import household as service
from app.services import weeks

router = APIRouter(prefix="/api", tags=["household"])
SessionDep = Annotated[Session, Depends(get_session)]


@router.get("/settings", response_model=HouseholdSettingsRead)
def get_settings(session: SessionDep):
    """Household settings; 404 until they have been saved for the first time."""
    try:
        return service.get_settings(session)
    except service.SettingsNotConfigured:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Household settings have not been set up") from None


@router.put("/settings", response_model=HouseholdSettingsRead)
def save_settings(
    data: HouseholdSettingsWrite,
    session: SessionDep,
    today: Annotated[date, Depends(get_today)],
    savings_amounts: SavingsAmounts = "per_transfer",
):
    """Choose where budget weeks start; savings transfers move to the new paydays.

    savings_amounts=per_month scales each transfer when the paydays change spacing, so each month stays about the same.
    """
    return weeks.save_settings(session, data, today, savings_amounts)
