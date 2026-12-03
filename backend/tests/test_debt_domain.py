from datetime import date
from decimal import Decimal

import pytest

from app.domain.debt import (
    DebtTerms,
    PayoffOrder,
    interest_over,
    months_between,
    next_fee_date,
    payment_to_clear,
    payoff_order,
    simulate,
)

TODAY = date(2026, 12, 3)


def terms(id, balance, apr, payment, **extra) -> DebtTerms:
    return DebtTerms(
        id=id,
        name=extra.pop("name", f"Debt {id}"),
        balance=Decimal(balance),
        apr=Decimal(apr),
        monthly_payment=Decimal(payment),
        **extra,
    )


@pytest.mark.parametrize(
    ("fee_month", "expected"),
    [(3, date(2027, 3, 1)), (12, date(2027, 12, 1)), (1, date(2027, 1, 1))],
)
def test_next_fee_date_is_the_next_fee_month_still_to_come(fee_month, expected):
    assert next_fee_date(fee_month, TODAY) == expected


def test_months_between_counts_calendar_months():
    assert months_between(TODAY, date(2027, 3, 1)) == 3
    assert months_between(TODAY, date(2026, 12, 31)) == 0


def test_a_zero_interest_debt_is_paid_off_in_balance_over_payment_months():
    result = simulate([terms(1, "300.00", "0", "100.00")], [1], TODAY)

    assert result.paid_off_on[1] == date(2027, 3, 1)
    assert result.total_interest == Decimal("0.00")


def test_interest_is_charged_monthly_on_the_balance():
    result = simulate([terms(1, "1200.00", "12", "1300.00")], [1], TODAY)

    assert result.total_interest == Decimal("12.00")
    assert result.paid_off_on[1] == date(2027, 1, 1)


def test_a_payment_that_never_covers_the_interest_never_pays_off():
    result = simulate([terms(1, "5000.00", "24", "100.00")], [1], TODAY)

    assert result.paid_off_on[1] is None
    assert result.debt_free_on is None


def test_a_card_with_a_balance_pays_its_annual_fee_in_the_fee_month():
    card = terms(1, "1000.00", "0", "50.00", annual_fee=Decimal("95.00"), fee_month=3)

    result = simulate([card], [1], TODAY, max_months=4)

    assert result.total_fees == Decimal("95.00")


def test_a_card_paid_off_before_its_fee_month_is_assumed_closed_and_pays_no_fee():
    card = terms(1, "200.00", "0", "100.00", annual_fee=Decimal("95.00"), fee_month=3)

    result = simulate([card], [1], TODAY)

    assert result.paid_off_on[1] == date(2027, 2, 1)
    assert result.total_fees == Decimal("0.00")


def test_a_paid_off_debts_payment_rolls_into_the_next_one_in_order():
    small = terms(1, "100.00", "0", "100.00")
    large = terms(2, "1000.00", "0", "100.00")

    result = simulate([small, large], [1, 2], TODAY)

    assert result.paid_off_on == {1: date(2027, 1, 1), 2: date(2027, 6, 1)}
    assert result.debt_free_on == date(2027, 6, 1)


def test_with_two_debts_and_no_extra_money_the_order_changes_nothing():
    cheap = terms(1, "500.00", "5", "50.00")
    costly = terms(2, "3000.00", "29", "100.00")

    one = simulate([cheap, costly], [1, 2], TODAY)
    other = simulate([cheap, costly], [2, 1], TODAY)

    assert (one.total_interest, one.paid_off_on) == (other.total_interest, other.paid_off_on)


def test_the_order_changes_total_interest_once_freed_money_has_a_choice():
    first_done = terms(1, "200.00", "0", "100.00")
    cheap = terms(2, "2000.00", "5", "60.00")
    costly = terms(3, "3000.00", "29", "100.00")

    cheap_first = simulate([first_done, cheap, costly], [1, 2, 3], TODAY)
    costly_first = simulate([first_done, cheap, costly], [1, 3, 2], TODAY)

    assert costly_first.total_interest < cheap_first.total_interest


def test_extra_money_each_month_goes_to_the_first_debt_in_order():
    result = simulate([terms(1, "600.00", "0", "100.00"), terms(2, "600.00", "0", "100.00")], [2, 1], TODAY, Decimal("200"))

    assert result.paid_off_on[2] == date(2027, 2, 1)


def test_a_debt_not_yet_in_repayment_gathers_interest_but_takes_no_payments():
    loan = terms(1, "1200.00", "12", "500.00", payments_start=date(2027, 3, 1))

    result = simulate([loan], [1], TODAY, max_months=2)

    assert result.total_interest == Decimal("24.12")
    assert result.paid_off_on[1] is None


def test_fees_then_smallest_balance_puts_fee_cards_first_soonest_fee_first():
    fee_late = terms(1, "900.00", "20", "30", annual_fee=Decimal("95"), fee_month=9, name="Late fee card")
    fee_soon = terms(2, "2500.00", "20", "60", annual_fee=Decimal("99"), fee_month=2, name="Soon fee card")
    small = terms(3, "300.00", "18", "25")
    big_costly = terms(4, "8000.00", "29", "200")
    not_started = terms(5, "100.00", "5", "50", payments_start=date(2027, 6, 1))

    ordered = payoff_order([fee_late, fee_soon, small, big_costly, not_started], PayoffOrder.FEES_THEN_BALANCE, TODAY)

    assert [debt.id for debt in ordered] == [2, 1, 3, 4, 5]


def test_fees_then_highest_apr_keeps_fee_cards_first():
    fee_card = terms(1, "900.00", "15", "30", annual_fee=Decimal("95"), fee_month=9)
    small = terms(2, "300.00", "18", "25")
    big_costly = terms(3, "8000.00", "29", "200")

    ordered = payoff_order([fee_card, small, big_costly], PayoffOrder.FEES_THEN_APR, TODAY)

    assert [debt.id for debt in ordered] == [1, 3, 2]


@pytest.mark.parametrize(
    ("balance", "apr", "months", "expected"),
    [("1200.00", "0", 3, "400.00"), ("1000.00", "12", 12, "88.85"), ("0", "20", 5, "0.00"), ("500.00", "0", 0, "500.00")],
)
def test_payment_to_clear_by_a_deadline(balance, apr, months, expected):
    assert payment_to_clear(Decimal(balance), Decimal(apr), months) == Decimal(expected)


def test_interest_over_the_next_year_at_the_debts_own_payment():
    assert interest_over(terms(1, "1200.00", "12", "1300.00"), TODAY, 12) == Decimal("12.00")
