import argparse
import sys
from datetime import date, timedelta
from decimal import Decimal

from dateutil.relativedelta import relativedelta
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.clock import get_today
from app.config import get_settings
from app.db import SessionLocal
from app.domain.budget import BillStatus
from app.domain.debt import DebtKind
from app.domain.pay import PayType
from app.domain.recurrence import Frequency, occurrences_between
from app.models import (
    BalanceSnapshot,
    Bill,
    BillOccurrence,
    Debt,
    DebtBalance,
    DebtPayment,
    Earner,
    HouseholdSettings,
    SavingsBalance,
    SavingsGoal,
    User,
    WorkWeek,
)
from app.services.auth import hash_password
from app.services.savings import bill_name

SEEDED_MODELS = (
    SavingsBalance,
    SavingsGoal,
    DebtPayment,
    DebtBalance,
    Debt,
    BillOccurrence,
    Bill,
    WorkWeek,
    Earner,
    BalanceSnapshot,
    HouseholdSettings,
)
PAYMENT_SITES = {
    "Rent": "https://example.com/rent",
    "Electric": "https://example.com/electric",
    "Credit card minimum": "https://example.com/credit-card",
    "Student loan": "https://example.com/student-loan",
}
FRIDAY = 4
HISTORY_MONTHS = 3

MONTHLY_BILLS = [
    ("Rent", "1450.00", 1, False),
    ("Car payment", "389.12", 1, False),
    ("Internet", "79.99", 1, True),
    ("Phone plan", "85.00", 1, True),
    ("Streaming bundle", "22.99", 1, True),
    ("Renter's insurance", "18.50", 1, False),
    ("Electric", "96.40", 12, False),
    ("Car insurance", "142.00", 15, False),
    ("Gym", "34.99", 15, True),
    ("Credit card minimum", "65.00", 22, False),
    ("Store card minimum", "35.00", 25, False),
    ("Student loan", "210.00", 28, False),
]


DEMO_EMAIL = "demo@example.com"
DEMO_PASSWORD = "sample-data-only"


class SeedRefused(Exception):
    """Raised when seeding would overwrite existing data without --reset, or run in production."""


def most_recent_friday(today: date) -> date:
    """Today if it is a Friday, otherwise the Friday before it."""
    return today - timedelta(days=(today.weekday() - FRIDAY) % 7)


def has_data(session: Session) -> bool:
    """True when any table the seed writes to already has rows."""
    return any(session.scalar(select(func.count()).select_from(model)) for model in SEEDED_MODELS)


def _bills(month_start: date) -> list[Bill]:
    """Fake bills anchored a few months back so the calendar has history to show."""
    history_start = month_start - relativedelta(months=HISTORY_MONTHS)
    bills = [
        Bill(
            name=name,
            amount=Decimal(amount),
            frequency=Frequency.MONTHS,
            anchor_date=history_start.replace(day=day),
            autopay=autopay,
        )
        for name, amount, day, autopay in MONTHLY_BILLS
    ]
    bills += [
        Bill(
            name="Alex's prescription",
            amount=Decimal("25.00"),
            frequency=Frequency.DAYS,
            interval_count=28,
            anchor_date=history_start + timedelta(days=4),
        ),
        Bill(
            name="Sam's prescription",
            amount=Decimal("15.00"),
            frequency=Frequency.DAYS,
            interval_count=30,
            anchor_date=history_start + timedelta(days=9),
        ),
        Bill(
            name="Water & sewer",
            amount=Decimal("128.75"),
            frequency=Frequency.MONTHS,
            interval_count=3,
            anchor_date=history_start.replace(day=20),
        ),
        Bill(
            name="Car registration",
            amount=Decimal("96.00"),
            frequency=Frequency.ONCE,
            anchor_date=month_start + relativedelta(months=1, days=7),
        ),
    ]
    return bills


def _mark_history(bills: list[Bill], today: date) -> None:
    """Clear every past due date except two: the latest stays pending, and the latest manual bill before it unpaid."""
    past = sorted(
        (
            (due, bill)
            for bill in bills
            if bill.anchor_date < today
            for due in occurrences_between(bill.rule(), bill.anchor_date, today - timedelta(days=1))
        ),
        key=lambda pair: (pair[0], pair[1].name),
    )
    if len(past) < 2:
        return
    pending = past[-1]
    overdue = next((pair for pair in reversed(past[:-1]) if not pair[1].autopay), None)
    for due, bill in past:
        if (due, bill) == pending:
            bill.occurrences.append(BillOccurrence(due_date=due, status=BillStatus.PAID_PENDING))
        elif (due, bill) != overdue:
            bill.occurrences.append(BillOccurrence(due_date=due, status=BillStatus.PAID_CLEARED))


def _debts(bills: list[Bill], today: date) -> list[Debt]:
    """Fake debts paid by the matching bills: a fee card due soon, a store card, a car loan and a student loan."""
    by_name = {bill.name: bill for bill in bills}
    statement_date = today - timedelta(days=12)
    fee_month = (today + relativedelta(months=3)).month
    specs = [
        ("Rewards Visa", DebtKind.CREDIT_CARD, "27.99", "2140.00", "Credit card minimum",
         {"annual_fee": Decimal("95.00"), "annual_fee_month": fee_month, "credit_limit": Decimal("6000.00")}),
        ("Store card", DebtKind.CREDIT_CARD, "29.99", "418.36", "Store card minimum",
         {"credit_limit": Decimal("1500.00")}),
        ("Car loan", DebtKind.LOAN, "4.90", "14820.55", "Car payment", {"original_balance": Decimal("24000.00")}),
        ("Student loan", DebtKind.LOAN, "6.80", "18400.00", "Student loan", {"original_balance": Decimal("21000.00")}),
    ]
    debts = []
    for name, kind, apr, balance, paid_by, extra in specs:
        debt = Debt(name=name, kind=kind, apr=Decimal(apr), bill=by_name[paid_by], **extra)
        debt.balances.append(DebtBalance(amount=Decimal(balance), as_of_date=statement_date))
        debts.append(debt)
    return debts


def _savings_goals(payday: date, today: date) -> list[SavingsGoal]:
    """Fake goals moved into savings every payday from the next one: an emergency fund and a vacation."""
    first = payday if payday >= today else payday + timedelta(days=7)
    specs = [
        ("Emergency fund", "100.00", "1250.00", "5000.00", None),
        ("Vacation", "50.00", "320.00", "2000.00", (today + relativedelta(months=8)).replace(day=1)),
    ]
    goals = []
    for name, per_payday, balance, target, target_date in specs:
        goal = SavingsGoal(
            name=name,
            target_amount=Decimal(target),
            target_date=target_date,
            bill=Bill(
                name=bill_name(name),
                amount=Decimal(per_payday),
                frequency=Frequency.WEEKS,
                anchor_date=first,
            ),
        )
        goal.balances.append(SavingsBalance(amount=Decimal(balance), as_of_date=today - timedelta(days=3)))
        goals.append(goal)
    return goals


def ensure_demo_user(session: Session) -> None:
    """Add the sample sign-in account if it doesn't exist yet; real accounts are never touched."""
    exists = session.scalar(select(User.id).where(User.email == DEMO_EMAIL))
    if exists is None:
        session.add(User(email=DEMO_EMAIL, name="Demo", password_hash=hash_password(DEMO_PASSWORD)))


def seed(session: Session, today: date, reset: bool = False) -> dict[str, int]:
    """Fill the database with a fake two-person household whose dates are relative to today."""
    if has_data(session):
        if not reset:
            raise SeedRefused("The database already has data. To delete it all and load the sample data, run: npm run seed -- --reset")
        for model in SEEDED_MODELS:
            session.execute(delete(model))

    payday = most_recent_friday(today)
    settings = HouseholdSettings(id=1, budget_anchor_payday=payday)
    session.add(settings)

    people = [
        Earner(
            name="Alex",
            pay_type=PayType.HOURLY,
            hourly_rate=Decimal("23.50"),
            withholding_percent=Decimal("17.80"),
            anchor_payday=payday,
        ),
        Earner(
            name="Sam",
            pay_type=PayType.HOURLY,
            hourly_rate=Decimal("19.25"),
            withholding_percent=Decimal("15.60"),
            default_weekly_hours=Decimal("36"),
            anchor_payday=payday,
        ),
    ]
    session.add_all(people)
    bills = _bills(today.replace(day=1))
    for bill in bills:
        bill.payment_url = PAYMENT_SITES.get(bill.name)
    session.add_all(bills)
    session.flush()
    settings.follows_earner_id = people[0].id

    last_full_week = people[0].schedule().workweek_starts(payday + timedelta(days=7))[0]
    people[0].work_weeks.append(WorkWeek(week_start=last_full_week, hours=Decimal("44.5")))
    people[1].work_weeks.append(WorkWeek(week_start=last_full_week, hours=Decimal("32")))
    _mark_history(bills, today)
    session.add_all(_debts(bills, today))
    goals = _savings_goals(payday, today)
    session.add_all(goals)

    ensure_demo_user(session)
    session.add(
        BalanceSnapshot(
            amount=Decimal("1840.27"),
            as_of_date=today,
            includes_same_day_pay=False if today == payday else None,
        )
    )
    session.commit()
    return {
        "people": len(people),
        "bills": len(bills) + len(goals),
        "payment_records": sum(len(bill.occurrences) for bill in bills),
    }


def main() -> int:
    """Command-line entry point: python -m app.seed [--reset]."""
    parser = argparse.ArgumentParser(description="Fill the local database with fake sample data.")
    parser.add_argument("--reset", action="store_true", help="delete existing data first")
    args = parser.parse_args()

    if get_settings().app_env == "production":
        print("Refusing to seed: APP_ENV is production.", file=sys.stderr)
        return 1

    with SessionLocal() as session:
        try:
            counts = seed(session, get_today(), reset=args.reset)
        except SeedRefused as error:
            print(error, file=sys.stderr)
            return 1

    print(
        f"Seeded {counts['people']} people, {counts['bills']} bills and "
        f"{counts['payment_records']} payment records."
    )
    print(f"Sign in as {DEMO_EMAIL} with the password {DEMO_PASSWORD}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
