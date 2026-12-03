from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.clock import get_today
from app.db import get_session
from app.domain.recurrence import next_occurrence
from app.models import Bill
from app.schemas import AlertsRead, BillCreate, BillRead, BillUpdate, OccurrenceRead, OccurrenceUpdate
from app.services import alerts
from app.services import bills as service

MAX_RANGE_DAYS = 400

router = APIRouter(prefix="/api", tags=["bills"])
SessionDep = Annotated[Session, Depends(get_session)]
TodayDep = Annotated[date, Depends(get_today)]


def _read(bill: Bill, today: date) -> BillRead:
    """API view of a bill, including its next due date on or after today (null once it has ended)."""
    return BillRead.model_validate(bill).model_copy(
        update={"next_due_date": next_occurrence(bill.rule(), today) if bill.is_active else None}
    )


def _not_found(bill_id: int) -> HTTPException:
    """404 response for a missing bill."""
    return HTTPException(status.HTTP_404_NOT_FOUND, f"Bill {bill_id} not found")


@router.get("/bills", response_model=list[BillRead])
def list_bills(session: SessionDep, today: TodayDep, include_inactive: bool = False):
    """List bills, hiding archived ones unless include_inactive is true."""
    return [_read(bill, today) for bill in service.list_bills(session, include_inactive)]


@router.post("/bills", response_model=BillRead, status_code=status.HTTP_201_CREATED)
def create_bill(data: BillCreate, session: SessionDep, today: TodayDep):
    """Add a bill."""
    return _read(service.create_bill(session, data), today)


@router.get("/bills/{bill_id}", response_model=BillRead)
def get_bill(bill_id: int, session: SessionDep, today: TodayDep):
    """Fetch one bill."""
    try:
        return _read(service.get_bill(session, bill_id), today)
    except service.BillNotFound:
        raise _not_found(bill_id)


@router.patch("/bills/{bill_id}", response_model=BillRead)
def update_bill(bill_id: int, data: BillUpdate, session: SessionDep, today: TodayDep):
    """Change some fields of a bill; schedule changes drop statuses for dates that no longer exist."""
    try:
        return _read(service.update_bill(session, bill_id, data), today)
    except service.BillNotFound:
        raise _not_found(bill_id)
    except service.InvalidBillChange as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error))


@router.delete("/bills/{bill_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_bill(bill_id: int, session: SessionDep):
    """Permanently delete a bill and its payment history."""
    try:
        service.delete_bill(session, bill_id)
    except service.BillNotFound:
        raise _not_found(bill_id)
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


@router.get("/alerts", response_model=AlertsRead)
def list_alerts(session: SessionDep, today: TodayDep):
    """Unpaid bills that are overdue or still due this pay period, and payments still processing."""
    return alerts.build_alerts(session, today)


@router.put("/bills/{bill_id}/occurrences/{due_date}", response_model=OccurrenceRead)
def set_occurrence(bill_id: int, due_date: date, data: OccurrenceUpdate, session: SessionDep, today: TodayDep):
    """Set the status (and optional one-off amount) for one due date of a bill."""
    try:
        return service.set_occurrence(
            session, bill_id, due_date, data.status, data.amount_override, today
        )
    except service.BillNotFound:
        raise _not_found(bill_id)
    except service.InvalidBillChange as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error))
