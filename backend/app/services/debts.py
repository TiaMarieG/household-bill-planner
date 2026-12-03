from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.domain.budget import BillStatus
from app.domain.debt import (
    CENT,
    ZERO,
    DebtKind,
    PayoffOrder,
    interest_over,
    monthly_rate,
    next_fee_date,
    months_between,
    payment_to_clear,
    payoff_order,
    simulate,
)
from app.domain.recurrence import Frequency
from app.models import Bill, BillOccurrence, Debt, DebtBalance, DebtPayment
from app.schemas import (
    DebtBalanceCreate,
    DebtCreate,
    DebtOverviewRead,
    DebtPaymentCreate,
    DebtRead,
    DebtStatus,
    DebtTotalsRead,
    DebtUpdate,
    PayoffPlanRead,
)

MAX_DAYS_AHEAD = 1
STALE_AFTER_DAYS = 45
REQUIRED_FIELDS = {"name", "kind", "apr"}


class DebtNotFound(Exception):
    """Raised when a debt id does not exist."""


class EntryNotFound(Exception):
    """Raised when a balance or payment id does not belong to the debt."""


class InvalidDebt(Exception):
    """Raised when a debt, balance or payment would be inconsistent or impossible."""


def get_debt(session: Session, debt_id: int) -> Debt:
    """One debt, or DebtNotFound."""
    debt = session.get(Debt, debt_id)
    if debt is None:
        raise DebtNotFound(debt_id)
    return debt


def _check(session: Session, debt: Debt, today: date) -> None:
    """Reject combinations the database would refuse, with messages a person can act on."""
    if debt.kind is DebtKind.LOAN and (debt.annual_fee is not None or debt.credit_limit is not None):
        raise InvalidDebt("Annual fees and credit limits only apply to credit cards")
    if (debt.annual_fee is None) != (debt.annual_fee_month is None):
        raise InvalidDebt("An annual fee needs the month it posts, and a fee month needs a fee")
    if debt.bill_id is not None:
        if session.get(Bill, debt.bill_id) is None:
            raise InvalidDebt(f"Bill {debt.bill_id} not found")
        if session.get(Bill, debt.bill_id).savings_goal is not None:
            raise InvalidDebt("That bill moves money into savings, so it can't pay a debt")
        taken = session.scalar(select(Debt.id).where(Debt.bill_id == debt.bill_id, Debt.id != debt.id))
        if taken is not None:
            raise InvalidDebt("That bill already pays another debt")
    for field in ("paid_off_on", "closed_on"):
        value = getattr(debt, field)
        if value is not None and value > today + timedelta(days=MAX_DAYS_AHEAD):
            raise InvalidDebt(f"{field} cannot be in the future")


def _check_entry_date(day: date, today: date) -> None:
    """Statement and payment dates can't be in the future."""
    if day > today + timedelta(days=MAX_DAYS_AHEAD):
        raise InvalidDebt("The date cannot be in the future")


def create_debt(session: Session, data: DebtCreate, today: date) -> Debt:
    """Add a debt along with the balance from its latest statement."""
    _check_entry_date(data.balance_as_of, today)
    fields = data.model_dump(exclude={"balance", "balance_as_of"})
    debt = Debt(**fields)
    _check(session, debt, today)
    debt.balances.append(DebtBalance(amount=data.balance, as_of_date=data.balance_as_of, recorded_at=func.clock_timestamp()))
    session.add(debt)
    _commit(session)
    session.refresh(debt)
    return debt


def update_debt(session: Session, debt_id: int, data: DebtUpdate, today: date) -> Debt:
    """Change the provided fields; null clears an optional field, such as unlinking a bill."""
    debt = get_debt(session, debt_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        if value is None and field in REQUIRED_FIELDS:
            raise InvalidDebt(f"{field} cannot be null")
        setattr(debt, field, value)
    try:
        _check(session, debt, today)
    except InvalidDebt:
        session.rollback()
        raise
    _commit(session)
    session.refresh(debt)
    return debt


def delete_debt(session: Session, debt_id: int) -> None:
    """Permanently delete a debt with its balance and payment history."""
    session.delete(get_debt(session, debt_id))
    session.commit()


def add_balance(session: Session, debt_id: int, data: DebtBalanceCreate, today: date) -> DebtBalance:
    """Record a new statement balance; payments are counted again from here."""
    debt = get_debt(session, debt_id)
    _check_entry_date(data.as_of_date, today)
    entry = DebtBalance(amount=data.amount, as_of_date=data.as_of_date, recorded_at=func.clock_timestamp())
    debt.balances.append(entry)
    session.commit()
    session.refresh(debt)
    session.refresh(entry)
    return entry


def delete_balance(session: Session, debt_id: int, balance_id: int) -> None:
    """Remove a mistaken statement balance, as long as another one remains."""
    debt = get_debt(session, debt_id)
    entry = next((row for row in debt.balances if row.id == balance_id), None)
    if entry is None:
        raise EntryNotFound(balance_id)
    if len(debt.balances) == 1:
        raise InvalidDebt("A debt needs at least one statement balance")
    debt.balances.remove(entry)
    session.commit()


def add_payment(session: Session, debt_id: int, data: DebtPaymentCreate, today: date) -> DebtPayment:
    """Record a payment made outside the linked bill."""
    debt = get_debt(session, debt_id)
    _check_entry_date(data.paid_on, today)
    entry = DebtPayment(amount=data.amount, paid_on=data.paid_on, recorded_at=func.clock_timestamp())
    debt.payments.append(entry)
    session.commit()
    session.refresh(debt)
    session.refresh(entry)
    return entry


def delete_payment(session: Session, debt_id: int, payment_id: int) -> None:
    """Remove a mistaken payment."""
    debt = get_debt(session, debt_id)
    entry = next((row for row in debt.payments if row.id == payment_id), None)
    if entry is None:
        raise EntryNotFound(payment_id)
    debt.payments.remove(entry)
    session.commit()


def _commit(session: Session) -> None:
    """Commit, turning a constraint the checks above didn't catch into InvalidDebt."""
    try:
        session.commit()
    except IntegrityError as error:
        session.rollback()
        raise InvalidDebt("That combination of values isn't allowed") from error


def monthly_payment(bill: Bill | None, today: date) -> Decimal | None:
    """What a linked bill pays per month on average; None without an active, repeating bill."""
    if bill is None or not bill.is_active or bill.frequency is Frequency.ONCE:
        return None
    if bill.until_date is not None and bill.until_date < today:
        return None
    per_month = {
        Frequency.MONTHS: Decimal(1),
        Frequency.WEEKS: Decimal(52) / Decimal(12),
        Frequency.DAYS: Decimal(365) / Decimal(12),
    }[bill.frequency]
    return (bill.amount * per_month / bill.interval_count).quantize(CENT, rounding=ROUND_HALF_UP)


def _bill_payments_since(session: Session, debt: Debt, statement: DebtBalance) -> Decimal:
    """Linked-bill due dates marked Paid – cleared after the statement was entered."""
    if debt.bill is None:
        return ZERO
    rows = session.scalars(
        select(BillOccurrence).where(
            BillOccurrence.bill_id == debt.bill.id,
            BillOccurrence.status == BillStatus.PAID_CLEARED,
            BillOccurrence.cleared_at > statement.recorded_at,
        )
    )
    return sum((row.amount_override if row.amount_override is not None else debt.bill.amount for row in rows), ZERO)


def _status(session: Session, debt: Debt, today: date) -> DebtStatus:
    """Where one debt stands today and where it's heading at its current payment."""
    statement = debt.balances[0]
    extra = sum((p.amount for p in debt.payments if p.recorded_at > statement.recorded_at), ZERO)
    paid = _bill_payments_since(session, debt, statement) + extra
    days = max((today - statement.as_of_date).days, 0)
    estimated_interest = ZERO
    if debt.kind is DebtKind.LOAN and days > 0:
        estimated_interest = (statement.amount * debt.apr / Decimal(100) / Decimal(365) * days).quantize(
            CENT, rounding=ROUND_HALF_UP
        )
    current = max(statement.amount - paid + estimated_interest, ZERO)

    payment = monthly_payment(debt.bill, today)
    terms = debt.terms(current, payment or ZERO)
    projection = simulate([terms], [debt.id], today)
    covers_interest = payment is not None and payment > (current * monthly_rate(debt.apr)).quantize(CENT)

    next_fee = next_fee_date(debt.annual_fee_month, today) if debt.annual_fee_month else None
    clear_before_fee = None
    if next_fee is not None and current > 0:
        clear_before_fee = payment_to_clear(current, debt.apr, months_between(today, next_fee))

    return DebtStatus(
        **DebtRead.model_validate(debt).model_dump(),
        bill_name=debt.bill.name if debt.bill else None,
        statement_balance=statement.amount,
        statement_date=statement.as_of_date,
        payments_since_statement=paid,
        estimated_interest=estimated_interest,
        current_balance=current,
        balance_is_estimate=estimated_interest > 0,
        statement_is_stale=days > STALE_AFTER_DAYS,
        monthly_payment=payment,
        in_repayment=terms.in_repayment(today),
        payment_covers_interest=covers_interest or current == 0,
        payoff_on=projection.paid_off_on[debt.id],
        interest_next_12_months=interest_over(terms, today, 12),
        next_fee_on=next_fee,
        payment_to_clear_before_fee=clear_before_fee,
        utilization_percent=_percent(current, debt.credit_limit),
        paid_off_percent=_percent(debt.original_balance - current, debt.original_balance)
        if debt.original_balance
        else None,
    )


def _percent(part: Decimal, whole: Decimal | None) -> Decimal | None:
    """part as a percentage of whole, to one decimal place, or None without a whole."""
    if not whole:
        return None
    return (max(part, ZERO) * 100 / whole).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)


def build_overview(session: Session, today: date, extra: Decimal = ZERO) -> DebtOverviewRead:
    """Open debts with their status, household totals, and the result of each payoff order.

    extra is money added each month on top of the debts' own payments, which always goes to the first
    unpaid debt in order; without it the order only matters once some debt is paid off.
    """
    debts = list(session.scalars(select(Debt).order_by(Debt.name, Debt.id)))
    open_debts = [debt for debt in debts if debt.paid_off_on is None]
    statuses = [_status(session, debt, today) for debt in open_debts]
    terms = [
        debt.terms(status.current_balance, status.monthly_payment or ZERO)
        for debt, status in zip(open_debts, statuses)
    ]

    plans = []
    for order in PayoffOrder:
        ids = [debt.id for debt in payoff_order(terms, order, today)]
        result = simulate(terms, ids, today, extra)
        plans.append(
            PayoffPlanRead(
                order=order,
                debt_ids=ids,
                paid_off_on=result.paid_off_on,
                total_interest=result.total_interest,
                total_fees=result.total_fees,
                debt_free_on=result.debt_free_on,
            )
        )

    fee_cards = [debt for debt in debts if debt.annual_fee and debt.closed_on is None]
    return DebtOverviewRead(
        today=today,
        extra_per_month=extra,
        debts=statuses,
        totals=DebtTotalsRead(
            total_debt=sum((s.current_balance for s in statuses), ZERO),
            monthly_payments=sum((s.monthly_payment or ZERO for s in statuses if s.in_repayment), ZERO),
            interest_next_12_months=sum((s.interest_next_12_months for s in statuses), ZERO),
            fees_next_12_months=sum((debt.annual_fee for debt in fee_cards), ZERO),
        ),
        plans=plans,
        paid_off=[DebtRead.model_validate(debt) for debt in debts if debt.paid_off_on is not None],
    )
