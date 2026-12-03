from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.domain.budget import (
    BillDue,
    BillStatus,
    BudgetWindow,
    IncomeDue,
    budget_window_containing,
    project_windows,
)
from app.domain.pay import PayType, gross_pay, net_pay
from app.models import BalanceSnapshot, Earner, PaycheckAmount, WorkWeek
from app.schemas import (
    BalanceRead,
    OccurrenceRead,
    PaidSinceRead,
    PaycheckRead,
    SummaryRead,
    WeekHoursRead,
    WindowRead,
)
from app.services.balances import latest_balance
from app.services.bills import OVERDUE_LOOKBACK_DAYS, cleared_since, list_occurrences
from app.services.earners import list_earners
from app.services.household import get_settings


def build_summary(session: Session, window_count: int, today: date) -> SummaryRead:
    """Project payday-to-payday windows forward from the latest bank balance, exactly as it was entered.

    Paid bills are ignored: the bank has already taken them out. Unpaid and processing bills come out of
    each week's "remaining". Bills marked paid after the balance was entered (or last confirmed) are listed
    so the balance can be updated if it doesn't include them yet.
    """
    schedule = get_settings(session).schedule()
    balance = latest_balance(session)

    first = budget_window_containing(schedule, balance.as_of_date)
    end = first.start + timedelta(days=schedule.period_days * window_count - 1)

    paychecks = [
        paycheck
        for earner in list_earners(session)
        for paycheck in _paychecks_for(session, earner, first.start, end, balance)
    ]
    paychecks.sort(key=lambda p: (p.payday, p.earner_name.lower(), p.earner_id))
    occurrences = list_occurrences(session, first.start - timedelta(days=OVERDUE_LOOKBACK_DAYS), end, today)

    summaries = project_windows(
        schedule,
        balance.as_of_date,
        window_count,
        balance.amount,
        incomes=[IncomeDue(p.earner_name, p.payday, p.net, p.deposited) for p in paychecks],
        bills=[BillDue(o.name, o.due_date, o.amount, o.status) for o in occurrences],
    )

    return SummaryRead(
        balance=BalanceRead.model_validate(balance),
        paid_since_balance=[
            PaidSinceRead(bill_id=bill_id, name=name, due_date=due_date, amount=amount)
            for bill_id, name, due_date, amount in cleared_since(session, balance.checked_since)
        ],
        windows=[
            WindowRead(
                start=s.window.start,
                end=s.window.end,
                starting_balance=s.starting_balance,
                incoming=s.incoming,
                unpaid=s.unpaid,
                pending_withdrawal=s.pending_withdrawal,
                overdue=s.overdue,
                savings=_savings_due(occurrences, s.window, include_overdue=index == 0),
                remaining=s.remaining,
                paychecks=[p for p in paychecks if s.window.contains(p.payday)],
                bills=[o for o in occurrences if s.window.contains(o.due_date)],
            )
            for index, s in enumerate(summaries)
        ],
    )


def _savings_due(occurrences: list[OccurrenceRead], window: BudgetWindow, include_overdue: bool) -> Decimal:
    """Savings transfers still to move by the end of a window; they're part of its bills, shown apart."""
    return sum(
        (
            o.amount
            for o in occurrences
            if o.savings_goal_id is not None
            and o.status is not BillStatus.PAID_CLEARED
            and o.due_date <= window.end
            and (include_overdue or o.due_date >= window.start)
        ),
        Decimal("0.00"),
    )


def _paychecks_for(
    session: Session, earner: Earner, start: date, end: date, balance: BalanceSnapshot
) -> list[PaycheckRead]:
    """Every paycheck one person receives within start..end, from saved or default hours, or a set amount."""
    domain = earner.to_domain()
    paydays = domain.schedule.paydays_between(start, end)
    if not paydays:
        return []

    first_week = domain.schedule.workweek_starts(paydays[0])[0]
    saved = {
        week.week_start: week.hours
        for week in session.scalars(
            select(WorkWeek).where(
                WorkWeek.earner_id == earner.id, WorkWeek.week_start.between(first_week, end)
            )
        )
    }

    expected = {
        row.payday: row.net
        for row in session.scalars(
            select(PaycheckAmount).where(
                PaycheckAmount.earner_id == earner.id, PaycheckAmount.payday.between(paydays[0], paydays[-1])
            )
        )
    }

    paychecks = []
    for payday in paydays:
        weeks = []
        if domain.pay_type is PayType.HOURLY:
            weeks = [
                WeekHoursRead(
                    week_start=week_start,
                    hours=saved.get(week_start, earner.default_weekly_hours),
                    is_default=week_start not in saved,
                )
                for week_start in domain.schedule.workweek_starts(payday)
            ]
        gross = gross_pay(domain, [week.hours for week in weeks])
        calculated = net_pay(domain, gross)
        paychecks.append(
            PaycheckRead(
                earner_id=earner.id,
                earner_name=earner.name,
                payday=payday,
                weeks=weeks,
                gross=gross,
                net=expected.get(payday, calculated),
                calculated_net=calculated,
                net_overridden=payday in expected,
                uses_default_hours=any(week.is_default for week in weeks),
                deposited=_is_deposited(payday, balance),
            )
        )
    return paychecks


def _is_deposited(payday: date, balance: BalanceSnapshot) -> bool:
    """Whether a paycheck is already reflected in the balance reading."""
    if payday < balance.as_of_date:
        return True
    if payday == balance.as_of_date:
        return bool(balance.includes_same_day_pay)
    return False
