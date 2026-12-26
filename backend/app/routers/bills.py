from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.clock import get_today
from app.db import get_session
from app.models import Bill
from app.schemas import (
    BillCreate,
    BillRead,
    BillUpdate,
    OccurrenceAdjust,
    OccurrenceRead,
    OccurrenceUpdate,
)
from app.services import bills as service

MAX_RANGE_DAYS = 400

router = APIRouter(prefix="/api", tags=["bills"])
SessionDep = Annotated[Session, Depends(get_session)]
TodayDep = Annotated[date, Depends(get_today)]


def _read_all(session: Session, bills: list[Bill], today: date) -> list[BillRead]:
    """API view of bills, each with its next due date on or after today (null once it has ended)."""
    next_due = service.next_due_dates(session, bills, today)
    return [
        BillRead.model_validate(bill).model_copy(update={"next_due_date": next_due[bill.id]}) for bill in bills
    ]


def _read(session: Session, bill: Bill, today: date) -> BillRead:
    """API view of one bill."""
    return _read_all(session, [bill], today)[0]


@router.get("/bills", response_model=list[BillRead])
def list_bills(session: SessionDep, today: TodayDep, include_inactive: bool = False):
    """List bills, hiding archived ones unless include_inactive is true."""
    return _read_all(session, service.list_bills(session, include_inactive), today)


@router.post("/bills", response_model=BillRead, status_code=status.HTTP_201_CREATED)
def create_bill(data: BillCreate, session: SessionDep, today: TodayDep):
    """Add a bill."""
    return _read(session, service.create_bill(session, data), today)


@router.get("/bills/{bill_id}", response_model=BillRead)
def get_bill(bill_id: int, session: SessionDep, today: TodayDep):
    """Fetch one bill."""
    return _read(session, service.get_bill(session, bill_id), today)


@router.patch("/bills/{bill_id}", response_model=BillRead)
def update_bill(bill_id: int, data: BillUpdate, session: SessionDep, today: TodayDep):
    """Change some fields of a bill; schedule changes drop statuses for dates that no longer exist."""
    return _read(session, service.update_bill(session, bill_id, data), today)


@router.delete("/bills/{bill_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_bill(bill_id: int, session: SessionDep):
    """Permanently delete a bill and its payment history."""
    service.delete_bill(session, bill_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/occurrences", response_model=list[OccurrenceRead])
def list_occurrences(
    session: SessionDep,
    today: TodayDep,
    start: Annotated[date, Query()],
    end: Annotated[date, Query()],
):
    """Every due date of every active bill between start and end, inclusive."""
    if end < start:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "end cannot be before start")
    if (end - start).days > MAX_RANGE_DAYS:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"range cannot exceed {MAX_RANGE_DAYS} days"
        )
    return service.list_occurrences(session, start, end, today)


@router.get("/overdue", response_model=list[OccurrenceRead])
def list_overdue(session: SessionDep, today: TodayDep):
    """Unpaid bills due in the last 60 days, oldest first, for the calendar's overdue count."""
    return service.list_overdue(session, today)


@router.put("/bills/{bill_id}/occurrences/{scheduled_date}", response_model=OccurrenceRead)
def set_occurrence(bill_id: int, scheduled_date: date, data: OccurrenceUpdate, session: SessionDep, today: TodayDep):
    """Set the status (and optional one-off amount) for one due date of a bill."""
    return service.set_occurrence(
        session, bill_id, scheduled_date, data.status, data.amount_override, today
    )


@router.put("/bills/{bill_id}/occurrences/{scheduled_date}/adjustment", response_model=OccurrenceRead)
def adjust_occurrence(
    bill_id: int, scheduled_date: date, data: OccurrenceAdjust, session: SessionDep, today: TodayDep
):
    """Give one due date its own amount and day without changing the rest of the bill."""
    return service.adjust_occurrence(session, bill_id, scheduled_date, data.amount_override, data.moved_to, today)
