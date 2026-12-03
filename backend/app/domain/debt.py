from dataclasses import dataclass
from datetime import date
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal
from enum import Enum

from dateutil.relativedelta import relativedelta

ZERO = Decimal("0.00")
CENT = Decimal("0.01")
MAX_MONTHS = 600


class DebtKind(str, Enum):
    """Credit cards carry annual fees and limits; loans don't."""

    CREDIT_CARD = "credit_card"
    LOAN = "loan"


class PayoffOrder(str, Enum):
    """Which debt gets money freed up by paying another off: fee cards always go first, then this rule."""

    FEES_THEN_BALANCE = "fees_then_balance"
    FEES_THEN_APR = "fees_then_apr"


@dataclass(frozen=True)
class DebtTerms:
    """What the payoff math needs to know about one debt."""

    id: int
    name: str
    balance: Decimal
    apr: Decimal
    monthly_payment: Decimal = ZERO
    annual_fee: Decimal = ZERO
    fee_month: int | None = None
    payments_start: date | None = None

    @property
    def has_fee(self) -> bool:
        """True for a card with an annual fee."""
        return self.annual_fee > 0 and self.fee_month is not None

    def in_repayment(self, on: date) -> bool:
        """True once payments have started, e.g. after a student loan's grace period."""
        return self.payments_start is None or self.payments_start <= on


@dataclass(frozen=True)
class PlanResult:
    """Outcome of paying debts in an order, rolling each paid-off debt's payment into the next."""

    order: tuple[int, ...]
    paid_off_on: dict[int, date | None]
    total_interest: Decimal
    total_fees: Decimal
    debt_free_on: date | None


def monthly_rate(apr: Decimal) -> Decimal:
    """An APR in percent as a monthly rate, e.g. 24% → 0.02."""
    return apr / Decimal(100) / Decimal(12)


def next_fee_date(fee_month: int, today: date) -> date:
    """The first day of the next fee month after today; a fee month already under way has likely posted."""
    candidate = date(today.year, fee_month, 1)
    return candidate if candidate > today else date(today.year + 1, fee_month, 1)


def months_between(start: date, end: date) -> int:
    """Whole calendar months from start's month to end's month."""
    return (end.year - start.year) * 12 + end.month - start.month


def payment_to_clear(balance: Decimal, apr: Decimal, months: int) -> Decimal:
    """Monthly payment that pays a balance off in the given number of months, rounded up to the cent."""
    if balance <= 0:
        return ZERO
    months = max(months, 1)
    rate = monthly_rate(apr)
    if rate == 0:
        payment = balance / months
    else:
        payment = balance * rate / (1 - (1 + rate) ** -months)
    return payment.quantize(CENT, rounding=ROUND_CEILING)


def payoff_order(debts: list[DebtTerms], order: PayoffOrder, today: date) -> list[DebtTerms]:
    """Debts in the order extra money should go to them.

    Cards with an annual fee come first, soonest fee first, so they can be cleared and closed before it
    posts. Then the rest by smallest balance or highest APR. Debts not yet in repayment come last.
    """

    def secondary(debt: DebtTerms) -> tuple:
        if order is PayoffOrder.FEES_THEN_APR:
            return (-debt.apr, debt.balance)
        return (debt.balance, -debt.apr)

    def key(debt: DebtTerms) -> tuple:
        fee_first = next_fee_date(debt.fee_month, today) if debt.has_fee else date.max
        return (not debt.in_repayment(today), not debt.has_fee, fee_first, *secondary(debt), debt.name, debt.id)

    return sorted(debts, key=key)


def simulate(
    debts: list[DebtTerms],
    order: list[int],
    today: date,
    extra: Decimal = ZERO,
    max_months: int = MAX_MONTHS,
) -> PlanResult:
    """Pay every debt month by month until all are paid off or max_months pass.

    Each month interest is added (and a card's annual fee in its fee month, while it still has a balance);
    then every debt in repayment gets its own payment, and whatever is left over, from extra or from debts
    already paid off, goes to the first unpaid debt in order. A paid-off card is assumed closed, so its fee
    stops. debt_free_on is None when the payments never catch up with the interest.
    """
    by_id = {debt.id: debt for debt in debts}
    balances = {debt.id: debt.balance for debt in debts}
    paid_off_on: dict[int, date | None] = {debt.id: today if debt.balance <= 0 else None for debt in debts}
    total_interest = ZERO
    total_fees = ZERO
    start = today.replace(day=1)

    for step in range(1, max_months + 1):
        if all(balance <= 0 for balance in balances.values()):
            break
        when = start + relativedelta(months=step)
        for debt in debts:
            if balances[debt.id] <= 0:
                continue
            interest = (balances[debt.id] * monthly_rate(debt.apr)).quantize(CENT, rounding=ROUND_HALF_UP)
            balances[debt.id] += interest
            total_interest += interest
            if debt.has_fee and debt.fee_month == when.month:
                balances[debt.id] += debt.annual_fee
                total_fees += debt.annual_fee

        budget = extra + sum((debt.monthly_payment for debt in debts if debt.in_repayment(when)), ZERO)
        for debt_id in order:
            debt = by_id[debt_id]
            if balances[debt_id] > 0 and debt.in_repayment(when):
                paid = min(debt.monthly_payment, balances[debt_id])
                balances[debt_id] -= paid
                budget -= paid
        for debt_id in order:
            if budget <= 0:
                break
            if balances[debt_id] > 0 and by_id[debt_id].in_repayment(when):
                paid = min(budget, balances[debt_id])
                balances[debt_id] -= paid
                budget -= paid

        for debt_id, balance in balances.items():
            if balance <= 0 and paid_off_on[debt_id] is None:
                paid_off_on[debt_id] = when

    finished = all(when is not None for when in paid_off_on.values())
    return PlanResult(
        order=tuple(order),
        paid_off_on=paid_off_on,
        total_interest=total_interest,
        total_fees=total_fees,
        debt_free_on=max(paid_off_on.values(), default=today) if finished else None,
    )


def interest_over(debt: DebtTerms, today: date, months: int) -> Decimal:
    """Interest one debt will cost over the next few months at its own payment."""
    return simulate([debt], [debt.id], today, max_months=months).total_interest
