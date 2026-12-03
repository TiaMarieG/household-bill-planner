from datetime import date, timedelta

import pytest
from sqlalchemy import event, func, select

from app.domain.budget import BillStatus
from app.models import Bill, BillOccurrence, Debt, SavingsGoal, User
from app.seed import DEMO_EMAIL, DEMO_PASSWORD, SeedRefused, most_recent_friday, seed
from app.services import auth
from app.services.bills import list_occurrences, list_overdue
from app.services.debts import build_overview
from app.services.savings import build_overview as savings_overview
from app.services.summary import build_summary

MONDAY = date(2026, 11, 9)


@pytest.mark.parametrize(
    ("today", "expected"),
    [
        (date(2026, 11, 6), date(2026, 11, 6)),
        (MONDAY, date(2026, 11, 6)),
        (date(2026, 11, 5), date(2026, 10, 30)),
    ],
)
def test_most_recent_friday(today, expected):
    assert most_recent_friday(today) == expected


def test_seed_creates_household(db_session):
    counts = seed(db_session, MONDAY)

    assert counts["people"] == 2
    assert counts["bills"] == db_session.scalar(select(func.count()).select_from(Bill)) == 18


def test_first_of_month_is_crowded(db_session):
    seed(db_session, MONDAY)

    due_on_first = list_occurrences(db_session, date(2026, 11, 1), date(2026, 11, 1), MONDAY)

    assert len(due_on_first) >= 6


def test_history_has_one_pending_one_overdue_and_the_rest_cleared(db_session):
    seed(db_session, MONDAY)

    past = list_occurrences(db_session, date(2026, 8, 1), MONDAY - timedelta(days=1), MONDAY)
    statuses = [o.status for o in past]

    assert statuses.count(BillStatus.PAID_PENDING) == 1
    assert statuses.count(BillStatus.UNPAID) == 1
    assert statuses.count(BillStatus.PAID_CLEARED) == len(past) - 2


def test_seeded_data_produces_a_summary(db_session):
    seed(db_session, MONDAY)

    summary = build_summary(db_session, window_count=6, today=MONDAY)

    assert summary.balance.as_of_date == MONDAY
    assert len(summary.windows) == 6
    assert not any(paycheck.uses_default_hours for paycheck in summary.windows[1].paychecks)
    assert all(paycheck.uses_default_hours for paycheck in summary.windows[2].paychecks)
    assert summary.windows[0].overdue > 0


def test_refuses_to_overwrite_without_reset(db_session):
    seed(db_session, MONDAY)

    with pytest.raises(SeedRefused):
        seed(db_session, MONDAY)


def test_reset_replaces_existing_data(db_session):
    seed(db_session, MONDAY)

    seed(db_session, MONDAY, reset=True)

    assert db_session.scalar(select(func.count()).select_from(Bill)) == 18


@pytest.mark.parametrize(
    "today",
    [date(2026, 1, 31), date(2028, 2, 29), date(2026, 11, 6), date(2026, 12, 31), date(2027, 3, 1)],
)
def test_seed_works_on_awkward_dates(db_session, today):
    seed(db_session, today)

    assert build_summary(db_session, window_count=3, today=today).windows
    assert db_session.scalar(select(func.count()).select_from(BillOccurrence)) > 0


def test_seed_adds_a_demo_sign_in_once_and_leaves_real_accounts_alone(db_session):
    real = auth.create_user(db_session, "alex@example.com", "Alex", "a real household password")
    seed(db_session, MONDAY)
    seed(db_session, MONDAY, reset=True)

    emails = db_session.scalars(select(User.email).order_by(User.email)).all()
    assert emails == ["alex@example.com", DEMO_EMAIL]
    assert auth.authenticate(db_session, DEMO_EMAIL, DEMO_PASSWORD, auth.utc_now()).name == "Demo"
    assert db_session.get(User, real.id) is real


@pytest.mark.parametrize("offset", range(7))
def test_sample_data_always_shows_one_overdue_manual_bill_and_some_autopay(db_session, offset):
    today = MONDAY + timedelta(days=offset)
    seed(db_session, today)

    overdue = list_overdue(db_session, today)

    assert len(overdue) == 1
    assert overdue[0].autopay is False
    autopay = db_session.scalars(select(Bill.name).where(Bill.autopay.is_(True)).order_by(Bill.name)).all()
    assert autopay == ["Gym", "Internet", "Phone plan", "Streaming bundle"]


def test_seeds_four_debts_each_paid_by_its_bill(db_session):
    seed(db_session, MONDAY)

    debts = db_session.scalars(select(Debt).order_by(Debt.name)).all()

    assert [(debt.name, debt.bill.name) for debt in debts] == [
        ("Car loan", "Car payment"),
        ("Rewards Visa", "Credit card minimum"),
        ("Store card", "Store card minimum"),
        ("Student loan", "Student loan"),
    ]
    assert all(len(debt.balances) == 1 for debt in debts)


def test_the_seeded_debts_produce_an_overview_with_the_fee_card_first(db_session):
    seed(db_session, MONDAY)

    result = build_overview(db_session, MONDAY)

    first = next(item for item in result.debts if item.id == result.plans[0].debt_ids[0])
    assert first.name == "Rewards Visa"
    assert all(item.payment_covers_interest for item in result.debts)
    assert result.plans[0].debt_free_on is not None


def test_seeds_two_savings_goals_moved_every_payday_from_the_next_one(db_session):
    seed(db_session, MONDAY)

    goals = db_session.scalars(select(SavingsGoal).order_by(SavingsGoal.name)).all()

    assert [(goal.name, goal.bill.name, goal.bill.anchor_date) for goal in goals] == [
        ("Emergency fund", "Savings: Emergency fund", date(2026, 11, 13)),
        ("Vacation", "Savings: Vacation", date(2026, 11, 13)),
    ]


@pytest.mark.parametrize(
    ("label", "load", "limit"),
    [
        ("calendar month", lambda s: list_occurrences(s, date(2026, 11, 1), date(2026, 12, 12), MONDAY), 3),
        ("overdue", lambda s: list_overdue(s, MONDAY), 3),
        ("debts", lambda s: build_overview(s, MONDAY), 5),
        ("savings", lambda s: savings_overview(s, MONDAY), 4),
    ],
)
def test_pages_load_in_a_fixed_number_of_queries(db_session, label, load, limit):
    """The query count doesn't grow with the number of bills, debts or goals."""
    seed(db_session, MONDAY)
    db_session.expire_all()
    statements = []
    bind = db_session.connection()
    listener = lambda *args: statements.append(args[2])  # noqa: E731
    event.listen(bind, "before_cursor_execute", listener)
    try:
        load(db_session)
    finally:
        event.remove(bind, "before_cursor_execute", listener)

    assert len(statements) <= limit, f"{label}: {len(statements)} queries"
