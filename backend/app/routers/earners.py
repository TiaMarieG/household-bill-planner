from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.clock import get_today
from app.db import get_session
from app.schemas import (
    EarnerCreate,
    EarnerRead,
    EarnerUpdate,
    PaycheckAmountRead,
    PaycheckAmountWrite,
    SavingsAmounts,
    WorkWeekRead,
    WorkWeekWrite,
)
from app.services import earners as service
from app.services import weeks

router = APIRouter(prefix="/api/earners", tags=["earners"])
SessionDep = Annotated[Session, Depends(get_session)]
TodayDep = Annotated[date, Depends(get_today)]


@router.get("", response_model=list[EarnerRead])
def list_earners(session: SessionDep, include_inactive: bool = False):
    """List people, hiding archived ones unless include_inactive is true."""
    return service.list_earners(session, include_inactive)


@router.post("", response_model=EarnerRead, status_code=status.HTTP_201_CREATED)
def create_earner(data: EarnerCreate, session: SessionDep, today: TodayDep):
    """Add a person and their pay settings; the first person added also sets where budget weeks start."""
    earner = service.create_earner(session, data)
    weeks.person_changed(session, earner, today)
    return earner


@router.get("/{earner_id}", response_model=EarnerRead)
def get_earner(earner_id: int, session: SessionDep):
    """Fetch one person."""
    return service.get_earner(session, earner_id)


@router.patch("/{earner_id}", response_model=EarnerRead)
def update_earner(
    earner_id: int,
    data: EarnerUpdate,
    session: SessionDep,
    today: TodayDep,
    savings_amounts: SavingsAmounts = "per_transfer",
):
    """Change pay settings; schedule changes drop hours for weeks that no longer line up.

    When the budget weeks follow this person, they take the new payday; savings_amounts works as it does for settings.
    """
    earner = service.update_earner(session, earner_id, data)
    weeks.person_changed(session, earner, today, savings_amounts)
    return earner


@router.delete("/{earner_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_earner(earner_id: int, session: SessionDep):
    """Permanently delete a person and their recorded hours."""
    service.delete_earner(session, earner_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{earner_id}/hours", response_model=list[WorkWeekRead])
def list_hours(
    earner_id: int,
    session: SessionDep,
    start: Annotated[date, Query()],
    end: Annotated[date, Query()],
):
    """Recorded hours for weeks starting between start and end; missing weeks use default hours."""
    if end < start:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "end cannot be before start")
    return service.list_hours(session, earner_id, start, end)


@router.put("/{earner_id}/hours/{week_start}", response_model=WorkWeekRead)
def set_hours(earner_id: int, week_start: date, data: WorkWeekWrite, session: SessionDep):
    """Record hours worked in the workweek that starts on week_start."""
    return service.set_hours(session, earner_id, week_start, data.hours)


@router.delete("/{earner_id}/hours/{week_start}", status_code=status.HTTP_204_NO_CONTENT)
def clear_hours(earner_id: int, week_start: date, session: SessionDep):
    """Remove recorded hours so the week uses the person's default hours again."""
    service.clear_hours(session, earner_id, week_start)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/{earner_id}/paychecks/{payday}", response_model=PaycheckAmountRead)
def set_paycheck_amount(earner_id: int, payday: date, data: PaycheckAmountWrite, session: SessionDep):
    """Set the take-home amount expected for one paycheck, replacing the calculated estimate."""
    return service.set_paycheck_amount(session, earner_id, payday, data.net)


@router.delete("/{earner_id}/paychecks/{payday}", status_code=status.HTTP_204_NO_CONTENT)
def clear_paycheck_amount(earner_id: int, payday: date, session: SessionDep):
    """Go back to calculating this paycheck from hours and pay settings."""
    service.clear_paycheck_amount(session, earner_id, payday)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
