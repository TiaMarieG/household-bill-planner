from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, selectinload

from app.domain.budget import BillStatus
from app.domain.recurrence import Frequency, occurrences_between
from app.errors import Invalid, NotFound
from app.models import Bill, BillOccurrence
from app.schemas import BillCreate, BillUpdate, OccurrenceRead

SCHEDULE_FIELDS = {"frequency", "interval_count", "anchor_date", "until_date"}
OVERDUE_LOOKBACK_DAYS = 60


class BillNotFound(NotFound):
    """Raised when a bill id does not exist."""

    what = "Bill"


class InvalidBillChange(Invalid):
    """Raised when a requested change would leave a bill or occurrence in an invalid state."""


def list_bills(session: Session, include_inactive: bool = False) -> list[Bill]:
    """All bills ordered by name, optionally including archived ones."""
    query = select(Bill).options(selectinload(Bill.savings_goal)).order_by(Bill.name, Bill.id)
    if not include_inactive:
        query = query.where(Bill.is_active.is_(True))
    return list(session.scalars(query))


def get_bill(session: Session, bill_id: int) -> Bill:
    """Fetch one bill or raise BillNotFound."""
    bill = session.get(Bill, bill_id)
    if bill is None:
        raise BillNotFound(bill_id)
    return bill


def create_bill(session: Session, data: BillCreate) -> Bill:
    """Insert a new bill and return it."""
    bill = Bill(**data.model_dump())
    session.add(bill)
    session.commit()
    session.refresh(bill)
    return bill


def update_bill(session: Session, bill_id: int, data: BillUpdate) -> Bill:
    """Apply the provided fields to a bill, dropping statuses for dates the new schedule no longer has."""
    bill = get_bill(session, bill_id)
    changes = data.model_dump(exclude_unset=True)
    if bill.savings_goal is not None and any(getattr(bill, field) != changes[field] for field in SCHEDULE_FIELDS & changes.keys()):
        raise InvalidBillChange("A savings transfer follows your payday, so its schedule can't be changed")
    for field, value in changes.items():
        if value is None and field != "until_date":
            raise InvalidBillChange(f"{field} cannot be null")
        setattr(bill, field, value)

    try:
        rule = bill.rule()
    except ValueError as error:
        session.rollback()
        raise InvalidBillChange(str(error)) from error

    if SCHEDULE_FIELDS & changes.keys():
        for occurrence in list(bill.occurrences):
            if occurrences_between(rule, occurrence.due_date, occurrence.due_date) != [occurrence.due_date]:
                bill.occurrences.remove(occurrence)

    session.commit()
    session.refresh(bill)
    return bill


def delete_bill(session: Session, bill_id: int) -> None:
    """Permanently delete a bill and all of its due-date statuses."""
    session.delete(get_bill(session, bill_id))
    session.commit()


def list_occurrences(session: Session, start: date, end: date, today: date) -> list[OccurrenceRead]:
    """Every due date of every active bill within start..end, merged with any stored status."""
    bills = list_bills(session)
    stored = {
        (row.bill_id, row.due_date): row
        for row in session.scalars(
            select(BillOccurrence).where(
                BillOccurrence.bill_id.in_([bill.id for bill in bills]),
                BillOccurrence.due_date.between(start, end),
            )
        )
    }

    results = []
    for bill in bills:
        for due_date in occurrences_between(bill.rule(), start, end):
            results.append(_to_read(bill, due_date, stored.get((bill.id, due_date)), today))
    return sorted(results, key=lambda item: (item.due_date, item.name.lower(), item.bill_id))


def list_overdue(session: Session, today: date) -> list[OccurrenceRead]:
    """Unpaid due dates from the last OVERDUE_LOOKBACK_DAYS up to yesterday, oldest first.

    Autopay dates are never overdue: they turn to processing on the day they are due.
    """
    since = today - timedelta(days=OVERDUE_LOOKBACK_DAYS)
    window = list_occurrences(session, since, today - timedelta(days=1), today)
    return [item for item in window if item.status is BillStatus.UNPAID]


def cleared_since(session: Session, since: datetime) -> list[tuple[int, str, date, Decimal]]:
    """(bill id, name, due date, amount) for each due date marked Paid – cleared after a moment, oldest due first."""
    rows = session.execute(
        select(Bill.id, Bill.name, BillOccurrence.due_date, Bill.amount, BillOccurrence.amount_override)
        .join(BillOccurrence.bill)
        .where(BillOccurrence.status == BillStatus.PAID_CLEARED, BillOccurrence.cleared_at > since)
        .order_by(BillOccurrence.due_date, Bill.name, Bill.id)
    ).all()
    return [
        (bill_id, name, due_date, override if override is not None else amount)
        for bill_id, name, due_date, amount, override in rows
    ]


def cleared_by_bill(session: Session, since_by_bill: dict[int, datetime]) -> dict[int, Decimal]:
    """For each bill id, the total of its due dates marked Paid – cleared after its moment, in one query.

    Used to add up what has moved toward a debt or a savings goal since its last statement.
    """
    totals = {bill_id: Decimal("0.00") for bill_id in since_by_bill}
    if not since_by_bill:
        return totals
    rows = session.execute(
        select(BillOccurrence.bill_id, BillOccurrence.cleared_at, BillOccurrence.amount_override, Bill.amount)
        .join(BillOccurrence.bill)
        .where(
            BillOccurrence.bill_id.in_(since_by_bill),
            BillOccurrence.status == BillStatus.PAID_CLEARED,
            BillOccurrence.cleared_at > min(since_by_bill.values()),
        )
    )
    for bill_id, cleared_at, override, amount in rows:
        if cleared_at is not None and cleared_at > since_by_bill[bill_id]:
            totals[bill_id] += override if override is not None else amount
    return totals


def monthly_amount(bill: Bill | None, today: date) -> Decimal | None:
    """What a bill comes to per month on average; None unless it's active, repeating and not ended."""
    if bill is None or not bill.is_active or bill.frequency is Frequency.ONCE:
        return None
    if bill.until_date is not None and bill.until_date < today:
        return None
    per_month = {
        Frequency.MONTHS: Decimal(1),
        Frequency.WEEKS: Decimal(52) / Decimal(12),
        Frequency.DAYS: Decimal(365) / Decimal(12),
    }[bill.frequency]
    return (bill.amount * per_month / bill.interval_count).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def set_occurrence(
    session: Session,
    bill_id: int,
    due_date: date,
    status: BillStatus,
    amount_override: Decimal | None,
    today: date,
) -> OccurrenceRead:
    """Record the status (and optional one-off amount) for one due date; the bill's default needs no row."""
    bill = get_bill(session, bill_id)
    if occurrences_between(bill.rule(), due_date, due_date) != [due_date]:
        raise InvalidBillChange(f"{bill.name} is not due on {due_date}")

    if status is bill.default_status(due_date, today) and amount_override is None:
        session.execute(
            delete(BillOccurrence).where(
                BillOccurrence.bill_id == bill_id, BillOccurrence.due_date == due_date
            )
        )
        session.commit()
        return _to_read(bill, due_date, None, today)

    cleared = status is BillStatus.PAID_CLEARED
    upsert = (
        insert(BillOccurrence)
        .values(
            bill_id=bill_id,
            due_date=due_date,
            status=status,
            amount_override=amount_override,
            cleared_at=func.clock_timestamp() if cleared else None,
        )
        .on_conflict_do_update(
            constraint="uq_bill_occurrences_bill_id_due_date",
            set_={
                "status": status,
                "amount_override": amount_override,
                "updated_at": func.now(),
                "cleared_at": func.coalesce(BillOccurrence.cleared_at, func.clock_timestamp()) if cleared else None,
            },
        )
        .returning(BillOccurrence)
    )
    row = session.scalars(upsert, execution_options={"populate_existing": True}).one()
    session.commit()
    return _to_read(bill, due_date, row, today)


def _to_read(bill: Bill, due_date: date, stored: BillOccurrence | None, today: date) -> OccurrenceRead:
    """Combine a bill's defaults with a stored status row, if there is one."""
    override = stored.amount_override if stored is not None else None
    return OccurrenceRead(
        bill_id=bill.id,
        name=bill.name,
        due_date=due_date,
        amount=override if override is not None else bill.amount,
        status=stored.status if stored is not None else bill.default_status(due_date, today),
        amount_overridden=override is not None,
        autopay=bill.autopay,
        savings_goal_id=bill.savings_goal_id,
    )
