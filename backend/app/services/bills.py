from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, selectinload

from app.domain.budget import BillStatus
from app.domain.recurrence import Frequency, RecurrenceRule, next_occurrence
from app.errors import Invalid, NotFound
from app.models import Bill, BillOccurrence
from app.schemas import BillCreate, BillUpdate, OccurrenceRead

SCHEDULE_FIELDS = {"frequency", "interval_count", "anchor_date", "until_date"}
KEEPS_PAID_DATES = SCHEDULE_FIELDS | {"amount", "autopay"}
PERIOD_DAYS = {Frequency.ONCE: 0, Frequency.DAYS: 1, Frequency.WEEKS: 7, Frequency.MONTHS: 30}
TRACKED_BEFORE_ADDED_DAYS = 60
MAX_MOVE_DAYS = 60
PAID_AMOUNT = func.coalesce(BillOccurrence.amount_override, BillOccurrence.kept_amount, Bill.amount)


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


def _keep_paid_dates(bill: Bill, today: date, through_last: bool) -> date | None:
    """Save every paid or processing date with the amount and status it has now, so a change can't rewrite it.

    through_last also keeps unpaid dates before the last paid one, which a new schedule would otherwise drop.
    Returns the last date kept, or None when nothing has been paid.
    """
    rows = {row.due_date: row for row in bill.occurrences}
    known = {day for day, row in rows.items() if row.kept_amount is not None}
    dates = known | set(bill.scheduled_between(bill.anchor_date, max([today, *rows])))
    status = {}
    for day in dates:
        row = rows.get(day)
        due = (row.moved_to if row else None) or day
        status[day] = (row.status if row else None) or bill.default_status(due, today)
    last = max(known | {day for day in dates if status[day] is not BillStatus.UNPAID}, default=None)

    for day in dates:
        if status[day] is BillStatus.UNPAID and not (through_last and last is not None and day < last):
            continue
        row = rows.get(day)
        if row is None:
            row = BillOccurrence(due_date=day)
            bill.occurrences.append(row)
        row.status = status[day]
        if row.kept_amount is None:
            row.kept_amount = bill.amount
    return last


def _keep_processing(bill: Bill, today: date) -> None:
    """Save a one-time bill's processing status, so turning autopay off doesn't make a sent payment unpaid."""
    row = next((row for row in bill.occurrences if row.due_date == bill.anchor_date), None)
    due = (row.moved_to if row else None) or bill.anchor_date
    if (row and row.status) or bill.default_status(due, today) is BillStatus.UNPAID:
        return
    if row is None:
        row = BillOccurrence(due_date=bill.anchor_date)
        bill.occurrences.append(row)
    row.status = BillStatus.PAID_PENDING


def _starts_after(last_kept: date | None, repeat_changed: bool, bill: Bill, today: date) -> date | None:
    """Where a new schedule takes over: at least half a repeat after the last kept date.

    That way moving a bill from the 1st to the 5th doesn't ask for the same month twice, and moving it from the
    28th to the 20th doesn't skip a month. A new repeat ("weekly" instead of "monthly") never adds past dates.
    """
    if last_kept is None:
        return None
    gap = max(1, (PERIOD_DAYS[bill.frequency] * bill.interval_count + 1) // 2)
    start = last_kept + timedelta(days=gap)
    return max(start, today) if repeat_changed and bill.frequency is not Frequency.ONCE else start


def change_bill(bill: Bill, changes: dict, today: date) -> None:
    """Set fields on a bill without touching its paid or processing dates. Raises ValueError for a bad schedule.

    Unpaid dates follow the change. A one-time bill has no history to protect, so its only date just changes.
    """
    changed = {field for field, value in changes.items() if getattr(bill, field) != value}
    new = {field: changes.get(field, getattr(bill, field)) for field in SCHEDULE_FIELDS}
    RecurrenceRule(new["frequency"], new["anchor_date"], new["interval_count"], new["until_date"])

    if bill.frequency is Frequency.ONCE and new["frequency"] is Frequency.ONCE:
        for row in bill.occurrences:
            if row.due_date == bill.anchor_date and row.kept_amount is None:
                row.amount_override = None if "amount" in changed else row.amount_override
                row.moved_to = None if "anchor_date" in changed else row.moved_to
                row.due_date = new["anchor_date"]
        if "autopay" in changed and "anchor_date" not in changed:
            _keep_processing(bill, today)
        for field in changed:
            setattr(bill, field, changes[field])
        return

    rescheduled = bool(changed & SCHEDULE_FIELDS)
    repeat_changed = bool(changed & {"frequency", "interval_count"})
    last_kept = _keep_paid_dates(bill, today, through_last=rescheduled) if changed & KEEPS_PAID_DATES else None
    for field in changed:
        setattr(bill, field, changes[field])
    if rescheduled:
        bill.schedule_from = _starts_after(last_kept, repeat_changed, bill, today)
        for row in list(bill.occurrences):
            if row.kept_amount is None and not bill.scheduled_between(row.due_date, row.due_date):
                bill.occurrences.remove(row)


def update_bill(session: Session, bill_id: int, data: BillUpdate, today: date) -> Bill:
    """Apply the provided fields to a bill, leaving dates already paid or processing as they were."""
    bill = get_bill(session, bill_id)
    changes = data.model_dump(exclude_unset=True)
    if bill.savings_goal is not None and any(getattr(bill, field) != changes[field] for field in SCHEDULE_FIELDS & changes.keys()):
        raise InvalidBillChange("A savings transfer follows your payday, so its schedule can't be changed")
    for field, value in changes.items():
        if value is None and field not in ("until_date", "payment_url"):
            raise InvalidBillChange(f"{field} cannot be null")
    try:
        change_bill(bill, changes, today)
    except ValueError as error:
        raise InvalidBillChange(str(error)) from error

    session.commit()
    session.refresh(bill)
    return bill


def delete_bill(session: Session, bill_id: int) -> None:
    """Permanently delete a bill and all of its due-date statuses."""
    session.delete(get_bill(session, bill_id))
    session.commit()


def next_due_dates(session: Session, bills: list[Bill], today: date) -> dict[int, date | None]:
    """Each bill's next due date from today on, counting dates moved to another day; None once archived or ended."""
    moves: dict[int, dict[date, date]] = {}
    for bill_id, scheduled, moved_to in session.execute(
        select(BillOccurrence.bill_id, BillOccurrence.due_date, BillOccurrence.moved_to).where(
            BillOccurrence.bill_id.in_([bill.id for bill in bills]), BillOccurrence.moved_to.is_not(None)
        )
    ):
        moves.setdefault(bill_id, {})[scheduled] = moved_to

    results = {}
    for bill in bills:
        moved = moves.get(bill.id, {})
        usual = next_occurrence(bill.rule(), max(today, bill.schedule_from or today))
        while usual in moved:
            usual = next_occurrence(bill.rule(), usual + timedelta(days=1))
        upcoming = [day for day in (usual, *moved.values()) if day is not None and day >= today]
        results[bill.id] = min(upcoming, default=None) if bill.is_active else None
    return results


def _tracked_from(bill: Bill, today: date) -> date:
    """The earliest due date that can still be owed: shortly before the bill was added, however long ago that was.

    A bill added with a first due date years back would otherwise report years of missed payments.
    """
    return min(bill.created_at.date(), today) - timedelta(days=TRACKED_BEFORE_ADDED_DAYS)


def list_occurrences(session: Session, start: date | None, end: date, today: date) -> list[OccurrenceRead]:
    """Every due date of every active bill within start..end, merged with any stored status, amount and move.

    Without a start, each bill goes back as far as it has been tracked, so nothing still owed is left out.
    """
    bills = list_bills(session)
    first = {bill.id: start or _tracked_from(bill, today) for bill in bills}
    earliest = min(first.values(), default=end)
    stored = {
        (row.bill_id, row.due_date): row
        for row in session.scalars(
            select(BillOccurrence).where(
                BillOccurrence.bill_id.in_([bill.id for bill in bills]),
                or_(BillOccurrence.due_date.between(earliest, end), BillOccurrence.moved_to.between(earliest, end)),
            )
        )
    }

    results = []
    for bill in bills:
        scheduled = set(bill.scheduled_between(first[bill.id], end))
        own = {
            due_date
            for (bill_id, due_date), row in stored.items()
            if bill_id == bill.id and (row.moved_to is not None or row.kept_amount is not None)
        }
        for due_date in scheduled | own:
            item = _to_read(bill, due_date, stored.get((bill.id, due_date)), today)
            if first[bill.id] <= item.due_date <= end:
                results.append(item)
    return sorted(results, key=lambda item: (item.due_date, item.name.lower(), item.bill_id, item.scheduled_date))


def list_overdue(session: Session, today: date) -> list[OccurrenceRead]:
    """Unpaid due dates up to yesterday, oldest first; each stays until it's paid or its bill is archived.

    Autopay dates are never overdue: they turn to processing on the day they are due.
    """
    past = list_occurrences(session, None, today - timedelta(days=1), today)
    return [item for item in past if item.status is BillStatus.UNPAID]


def cleared_since(session: Session, since: datetime) -> list[tuple[int, str, date, Decimal]]:
    """(bill id, name, due date, amount) for each due date marked Paid – cleared after a moment, oldest due first."""
    due_on = func.coalesce(BillOccurrence.moved_to, BillOccurrence.due_date)
    rows = session.execute(
        select(Bill.id, Bill.name, due_on, PAID_AMOUNT)
        .join(BillOccurrence.bill)
        .where(BillOccurrence.status == BillStatus.PAID_CLEARED, BillOccurrence.cleared_at > since)
        .order_by(due_on, Bill.name, Bill.id)
    ).all()
    return [tuple(row) for row in rows]


def cleared_by_bill(session: Session, since_by_bill: dict[int, datetime]) -> dict[int, Decimal]:
    """For each bill id, the total of its due dates marked Paid – cleared after its moment, in one query.

    Used to add up what has moved toward a debt or a savings goal since its last statement.
    """
    totals = {bill_id: Decimal("0.00") for bill_id in since_by_bill}
    if not since_by_bill:
        return totals
    rows = session.execute(
        select(BillOccurrence.bill_id, BillOccurrence.cleared_at, PAID_AMOUNT)
        .join(BillOccurrence.bill)
        .where(
            BillOccurrence.bill_id.in_(since_by_bill),
            BillOccurrence.status == BillStatus.PAID_CLEARED,
            BillOccurrence.cleared_at > min(since_by_bill.values()),
        )
    )
    for bill_id, cleared_at, amount in rows:
        if cleared_at is not None and cleared_at > since_by_bill[bill_id]:
            totals[bill_id] += amount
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


def _find_occurrence(session: Session, bill_id: int, scheduled: date) -> tuple[Bill, BillOccurrence | None]:
    """The bill and this date's saved row, if any, once the date is confirmed to be one of its due dates.

    The row stays locked until the change is saved, so two people changing the same date take turns.
    """
    bill = get_bill(session, bill_id)
    stored = session.scalar(
        select(BillOccurrence)
        .where(BillOccurrence.bill_id == bill_id, BillOccurrence.due_date == scheduled)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    kept = stored is not None and stored.kept_amount is not None
    if not kept and not bill.scheduled_between(scheduled, scheduled):
        raise InvalidBillChange(f"{bill.name} is not due on {scheduled}")
    return bill, stored


def _save_occurrence(
    session: Session, bill: Bill, scheduled: date, stored: BillOccurrence | None, changes: dict, today: date
) -> OccurrenceRead:
    """Write only what changed about one due date, or remove its row when nothing differs from the bill's defaults."""
    before = {field: getattr(stored, field, None) for field in ("status", "amount_override", "moved_to", "kept_amount")}
    after = before | changes
    if after["kept_amount"] is None and after["status"] is bill.default_status(after["moved_to"] or scheduled, today):
        after["status"] = None

    if all(value is None for value in after.values()):
        session.execute(
            delete(BillOccurrence).where(BillOccurrence.bill_id == bill.id, BillOccurrence.due_date == scheduled)
        )
        session.commit()
        return _to_read(bill, scheduled, None, today)

    written = {field: value for field, value in after.items() if value != before[field]}
    if "status" in written:
        written["cleared_at"] = func.clock_timestamp() if after["status"] is BillStatus.PAID_CLEARED else None
    upsert = (
        insert(BillOccurrence)
        .values(bill_id=bill.id, due_date=scheduled, **written)
        .on_conflict_do_update(
            constraint="uq_bill_occurrences_bill_id_due_date", set_={**written, "updated_at": func.now()}
        )
        .returning(BillOccurrence)
    )
    row = session.scalars(upsert, execution_options={"populate_existing": True}).one()
    session.commit()
    return _to_read(bill, scheduled, row, today)


def set_occurrence(session: Session, bill_id: int, scheduled: date, status: BillStatus, today: date) -> OccurrenceRead:
    """Record the status for one due date, keeping any one-off amount and the day it was moved to."""
    bill, stored = _find_occurrence(session, bill_id, scheduled)
    return _save_occurrence(session, bill, scheduled, stored, {"status": status}, today)


def adjust_occurrence(
    session: Session,
    bill_id: int,
    scheduled: date,
    amount_override: Decimal | None,
    moved_to: date | None,
    today: date,
) -> OccurrenceRead:
    """Give one due date its own amount and day, or put either back to usual (None), keeping its status."""
    bill, stored = _find_occurrence(session, bill_id, scheduled)
    if moved_to == scheduled:
        moved_to = None
    if moved_to is not None:
        if bill.savings_goal is not None:
            raise InvalidBillChange("A savings transfer follows your payday, so it can't be moved")
        if abs((moved_to - scheduled).days) > MAX_MOVE_DAYS:
            raise InvalidBillChange(f"A due date can move at most {MAX_MOVE_DAYS} days")
    usual = (stored.kept_amount if stored is not None else None) or bill.amount
    if amount_override == usual:
        amount_override = None
    changes = {"amount_override": amount_override, "moved_to": moved_to}
    return _save_occurrence(session, bill, scheduled, stored, changes, today)


def _to_read(bill: Bill, scheduled: date, stored: BillOccurrence | None, today: date) -> OccurrenceRead:
    """Combine a bill's defaults with a stored row for one scheduled date, if there is one."""
    override = stored.amount_override if stored is not None else None
    usual = (stored.kept_amount if stored is not None else None) or bill.amount
    due_date = (stored.moved_to if stored is not None else None) or scheduled
    status = (stored.status if stored is not None else None) or bill.default_status(due_date, today)
    return OccurrenceRead(
        bill_id=bill.id,
        name=bill.name,
        due_date=due_date,
        scheduled_date=scheduled,
        amount=override if override is not None else usual,
        usual_amount=usual,
        status=status,
        repeats=bill.frequency is not Frequency.ONCE,
        amount_overridden=override is not None,
        autopay=bill.autopay,
        savings_goal_id=bill.savings_goal_id,
    )
