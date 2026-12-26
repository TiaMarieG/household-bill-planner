from datetime import date, timedelta
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.domain.recurrence import Frequency
from app.errors import Invalid, NotFound, check_not_future
from app.models import Bill, SavingsBalance, SavingsGoal
from app.schemas import (
    SavingsBalanceCreate,
    SavingsGoalCreate,
    SavingsGoalStatus,
    SavingsGoalUpdate,
    SavingsOverviewRead,
)
from app.services.bills import change_bill, cleared_by_bill, monthly_amount
from app.services.household import get_settings

ZERO = Decimal("0.00")
CENT = Decimal("0.01")
BILL_PREFIX = "Savings: "


class GoalNotFound(NotFound):
    """Raised when a savings goal id does not exist."""

    what = "Savings goal"


class InvalidGoal(Invalid):
    """Raised when a goal or balance would be impossible."""


def bill_name(goal_name: str) -> str:
    """The name of a goal's transfer bill, e.g. "Savings: Emergency fund", within the 100-character limit."""
    return (BILL_PREFIX + goal_name)[:100]


def get_goal(session: Session, goal_id: int) -> SavingsGoal:
    """One goal, or GoalNotFound."""
    goal = session.get(SavingsGoal, goal_id)
    if goal is None:
        raise GoalNotFound(goal_id)
    return goal


def _next_payday(schedule, today: date) -> date:
    """The first household payday on or after today."""
    return schedule.paydays_between(today, today + timedelta(days=schedule.period_days - 1))[0]


def follow_payday(session: Session, today: date) -> int:
    """Put every savings transfer back on the household payday schedule after it changes; returns how many moved.

    A transfer whose first date is still a payday keeps it and only takes the new spacing, so its history
    stays on the calendar. Any other moves to the next payday on or after today. Stored statuses are kept,
    so transfers already moved still count toward their goal and the bank balance.
    """
    schedule = get_settings(session).schedule()
    weeks = schedule.period_days // 7
    moved = 0
    for goal in session.scalars(select(SavingsGoal).where(SavingsGoal.bill_id.is_not(None))):
        bill = goal.bill
        aligned = schedule.is_payday(bill.anchor_date)
        if aligned and bill.frequency is Frequency.WEEKS and bill.interval_count == weeks and bill.until_date is None:
            continue
        changes = {"frequency": Frequency.WEEKS, "interval_count": weeks, "until_date": None}
        if not aligned:
            changes["anchor_date"] = _next_payday(schedule, today)
        change_bill(bill, changes, today)
        moved += 1
    session.commit()
    return moved


def rescale_transfers(session: Session, old_weeks: int, new_weeks: int, today: date) -> None:
    """Scale every savings transfer for paydays new_weeks apart instead of old_weeks, so each month stays about the same."""
    for goal in session.scalars(select(SavingsGoal).where(SavingsGoal.bill_id.is_not(None))):
        amount = (goal.bill.amount * new_weeks / old_weeks).quantize(CENT, rounding=ROUND_HALF_UP)
        change_bill(goal.bill, {"amount": amount}, today)


def create_goal(session: Session, data: SavingsGoalCreate, today: date) -> SavingsGoal:
    """Add a goal with today's balance, and the bill that moves money into it every household payday.

    The first transfer is the next payday on or after today, so no past transfers show up as overdue.
    Raises SettingsNotConfigured when there's no household payday yet.
    """
    check_not_future(data.balance_as_of, today)
    schedule = get_settings(session).schedule()
    first = _next_payday(schedule, today)
    goal = SavingsGoal(
        name=data.name,
        target_amount=data.target_amount,
        target_date=data.target_date,
        bill=Bill(
            name=bill_name(data.name),
            amount=data.per_payday,
            frequency=Frequency.WEEKS,
            interval_count=schedule.period_days // 7,
            anchor_date=first,
        ),
    )
    goal.balances.append(
        SavingsBalance(amount=data.balance, as_of_date=data.balance_as_of, recorded_at=func.clock_timestamp())
    )
    session.add(goal)
    session.commit()
    session.refresh(goal)
    return goal


def update_goal(session: Session, goal_id: int, data: SavingsGoalUpdate, today: date) -> SavingsGoal:
    """Change a goal; its name, amount and archived state carry over to its transfer bill."""
    goal = get_goal(session, goal_id)
    changes = data.model_dump(exclude_unset=True)
    for field in ("name", "per_payday", "is_active"):
        if field in changes and changes[field] is None:
            raise InvalidGoal(f"{field} cannot be null")
    if "name" in changes:
        goal.name = changes["name"]
        if goal.bill is not None:
            goal.bill.name = bill_name(changes["name"])
    if "per_payday" in changes:
        if goal.bill is None:
            raise InvalidGoal("This goal's transfer bill was deleted, so it has no amount to change")
        change_bill(goal.bill, {"amount": changes["per_payday"]}, today)
    if "is_active" in changes:
        goal.is_active = changes["is_active"]
        if goal.bill is not None:
            goal.bill.is_active = changes["is_active"]
    for field in ("target_amount", "target_date"):
        if field in changes:
            setattr(goal, field, changes[field])
    session.commit()
    session.refresh(goal)
    return goal


def delete_goal(session: Session, goal_id: int) -> None:
    """Delete a goal, its balance history and its transfer bill."""
    goal = get_goal(session, goal_id)
    if goal.bill is not None:
        session.delete(goal.bill)
    session.delete(goal)
    session.commit()


def add_balance(session: Session, goal_id: int, data: SavingsBalanceCreate, today: date) -> SavingsBalance:
    """Record the balance read off the account; transfers are counted again from here."""
    goal = get_goal(session, goal_id)
    check_not_future(data.as_of_date, today)
    entry = SavingsBalance(amount=data.amount, as_of_date=data.as_of_date, recorded_at=func.clock_timestamp())
    goal.balances.append(entry)
    session.commit()
    session.refresh(entry)
    return entry


def _upcoming_transfers(bill: Bill, today: date, until: date) -> list[date]:
    """The transfer bill's due dates from today through until."""
    return bill.scheduled_between(today, until)


def _status(goal: SavingsGoal, moved: Decimal, today: date) -> SavingsGoalStatus:
    """Where one goal stands today and when it reaches its target; moved is what its transfers added since the latest balance."""
    statement = goal.balances[0]
    current = statement.amount + moved
    bill = goal.bill if goal.bill is not None and goal.bill.is_active else None
    per_payday = bill.amount if bill else None
    per_month = None
    next_transfer = None
    if bill is not None:
        per_month = monthly_amount(bill, today)
        upcoming = _upcoming_transfers(bill, today, today + timedelta(days=7 * bill.interval_count))
        next_transfer = upcoming[0] if upcoming else None

    target = goal.target_amount
    progress = reaches = needed = on_track = None
    if target is not None:
        progress = (min(current, target) * 100 / target).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
        remaining = target - current
        if remaining <= 0:
            reaches, on_track = today, True
        else:
            if bill is not None:
                count = int((remaining / bill.amount).to_integral_value(rounding=ROUND_CEILING))
                horizon = today + timedelta(days=7 * bill.interval_count * count)
                dates = _upcoming_transfers(bill, today, horizon)
                reaches = dates[count - 1] if len(dates) >= count else None
            if goal.target_date is not None and bill is not None:
                left = _upcoming_transfers(bill, today, goal.target_date)
                needed = (remaining / len(left)).quantize(CENT, rounding=ROUND_CEILING) if left else remaining
                on_track = reaches is not None and reaches <= goal.target_date

    return SavingsGoalStatus(
        id=goal.id,
        name=goal.name,
        is_active=goal.is_active,
        bill_id=goal.bill_id,
        bill_name=goal.bill.name if goal.bill is not None else None,
        per_payday=per_payday,
        per_month=per_month,
        next_transfer_on=next_transfer,
        statement_balance=statement.amount,
        statement_date=statement.as_of_date,
        moved_since_statement=moved,
        current_balance=current,
        target_amount=target,
        target_date=goal.target_date,
        progress_percent=progress,
        reaches_target_on=reaches,
        per_payday_to_hit_date=needed,
        on_track=on_track,
    )


def build_overview(session: Session, today: date) -> SavingsOverviewRead:
    """Active goals with their status and totals, plus archived goals."""
    goals = list(
        session.scalars(
            select(SavingsGoal)
            .options(selectinload(SavingsGoal.balances), selectinload(SavingsGoal.bill))
            .order_by(SavingsGoal.name, SavingsGoal.id)
        )
    )
    moved = cleared_by_bill(session, {goal.bill_id: goal.balances[0].recorded_at for goal in goals if goal.bill_id is not None})
    statuses = [_status(goal, moved.get(goal.bill_id, ZERO), today) for goal in goals]
    active = [status for status in statuses if status.is_active]
    return SavingsOverviewRead(
        goals=active,
        archived=[status for status in statuses if not status.is_active],
        total_saved=sum((status.current_balance for status in statuses), ZERO),
        per_payday=sum((status.per_payday or ZERO for status in active), ZERO),
        per_month=sum((status.per_month or ZERO for status in active), ZERO),
    )
