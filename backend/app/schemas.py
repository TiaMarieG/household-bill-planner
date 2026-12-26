from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.domain.budget import BillStatus
from app.domain.debt import DebtKind, PayoffOrder
from app.domain.pay import PayType
from app.domain.recurrence import Frequency

Money = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
BillName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


def _check_payment_url(url: str) -> str:
    """Accept only ordinary web addresses: other kinds can run code when clicked, and none may carry a login."""
    try:
        parts = urlsplit(url)
        host = parts.hostname
    except ValueError:
        host = None
    if not host or parts.scheme not in ("http", "https") or any(char.isspace() for char in url):
        raise ValueError("payment_url must be a web address starting with https:// or http://")
    if "@" in parts.netloc:
        raise ValueError("payment_url cannot include a username or password")
    return url


PaymentUrl = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500), AfterValidator(_check_payment_url)]


class BillCreate(BaseModel):
    """Fields required to add a bill."""

    name: BillName
    amount: Money
    frequency: Frequency
    interval_count: int = Field(default=1, ge=1, le=366)
    anchor_date: date
    until_date: date | None = None
    autopay: bool = False
    payment_url: PaymentUrl | None = None

    @model_validator(mode="after")
    def _until_not_before_anchor(self) -> "BillCreate":
        """Reject an end date that comes before the first due date."""
        if self.until_date is not None and self.until_date < self.anchor_date:
            raise ValueError("until_date cannot be before anchor_date")
        return self


class BillUpdate(BaseModel):
    """Fields that can be changed on an existing bill; omitted fields stay as they are."""

    name: BillName | None = None
    amount: Money | None = None
    frequency: Frequency | None = None
    interval_count: int | None = Field(default=None, ge=1, le=366)
    anchor_date: date | None = None
    until_date: date | None = None
    is_active: bool | None = None
    autopay: bool | None = None
    payment_url: PaymentUrl | None = None


class BillRead(BaseModel):
    """A bill as returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    amount: Decimal
    frequency: Frequency
    interval_count: int
    anchor_date: date
    until_date: date | None
    is_active: bool
    autopay: bool
    payment_url: str | None
    savings_goal_id: int | None = None
    next_due_date: date | None = None


class OccurrenceRead(BaseModel):
    """One due date of a bill, with the amount and status that apply to that date.

    due_date is the day it is due; scheduled_date is the day the bill's schedule gives, which identifies it.
    They differ only when this one date was moved. usual_amount is the amount without a one-off change.
    """

    bill_id: int
    name: str
    due_date: date
    scheduled_date: date
    amount: Decimal
    usual_amount: Decimal
    status: BillStatus
    amount_overridden: bool
    repeats: bool
    payment_url: str | None
    autopay: bool
    savings_goal_id: int | None = None


class OccurrenceUpdate(BaseModel):
    """New status for one due date, plus an optional one-off amount (null uses the bill's amount)."""

    status: BillStatus
    amount_override: Money | None = None


class OccurrenceAdjust(BaseModel):
    """One-off amount and day for one due date; null puts either back to the bill's usual."""

    amount_override: Money | None
    moved_to: date | None


Percent = Annotated[Decimal, Field(ge=0, lt=100, max_digits=5, decimal_places=2)]
Hours = Annotated[Decimal, Field(ge=0, le=168, max_digits=5, decimal_places=2)]
PersonName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]


SavingsAmounts = Literal["per_transfer", "per_month"]


class HouseholdSettingsWrite(BaseModel):
    """Where budget weeks start: on a person's payday (follows_earner_id), or on a payday cycle of your own."""

    follows_earner_id: int | None = None
    budget_anchor_payday: date | None = None
    budget_weeks_per_period: int = Field(default=1, ge=1, le=4)

    @model_validator(mode="after")
    def needs_a_payday(self) -> "HouseholdSettingsWrite":
        """Either a person to follow or a payday to start from is required."""
        if self.follows_earner_id is None and self.budget_anchor_payday is None:
            raise ValueError("Choose whose payday the weeks follow, or a payday to start from")
        return self


class HouseholdSettingsRead(BaseModel):
    """Household settings as returned by the API; the payday cycle is the followed person's when there is one."""

    model_config = ConfigDict(from_attributes=True)

    budget_anchor_payday: date
    budget_weeks_per_period: int
    follows_earner_id: int | None


class EarnerCreate(BaseModel):
    """Fields required to add a person who brings in pay."""

    name: PersonName
    pay_type: PayType
    hourly_rate: Money | None = None
    annual_salary: Money | None = None
    withholding_percent: Percent
    default_weekly_hours: Hours = Decimal("40")
    overtime_threshold_hours: Annotated[Decimal, Field(gt=0, le=168, decimal_places=2)] = Decimal("40")
    overtime_multiplier: Annotated[Decimal, Field(ge=1, le=3, decimal_places=2)] = Decimal("1.5")
    anchor_payday: date
    weeks_per_period: int = Field(default=1, ge=1, le=4)
    days_from_period_end_to_payday: int = Field(default=6, ge=0, le=31)

    @model_validator(mode="after")
    def _pay_matches_type(self) -> "EarnerCreate":
        """Hourly people need an hourly rate; salaried people need an annual salary."""
        if self.pay_type is PayType.HOURLY and self.hourly_rate is None:
            raise ValueError("hourly_rate is required for hourly pay")
        if self.pay_type is PayType.SALARY and self.annual_salary is None:
            raise ValueError("annual_salary is required for salary pay")
        return self


class EarnerUpdate(BaseModel):
    """Fields that can be changed on a person; omitted fields stay as they are."""

    name: PersonName | None = None
    pay_type: PayType | None = None
    hourly_rate: Money | None = None
    annual_salary: Money | None = None
    withholding_percent: Percent | None = None
    default_weekly_hours: Hours | None = None
    overtime_threshold_hours: Annotated[Decimal, Field(gt=0, le=168, decimal_places=2)] | None = None
    overtime_multiplier: Annotated[Decimal, Field(ge=1, le=3, decimal_places=2)] | None = None
    anchor_payday: date | None = None
    weeks_per_period: int | None = Field(default=None, ge=1, le=4)
    days_from_period_end_to_payday: int | None = Field(default=None, ge=0, le=31)
    is_active: bool | None = None


class EarnerRead(BaseModel):
    """A person's pay settings as returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    pay_type: PayType
    hourly_rate: Decimal | None
    annual_salary: Decimal | None
    withholding_percent: Decimal
    default_weekly_hours: Decimal
    overtime_threshold_hours: Decimal
    overtime_multiplier: Decimal
    anchor_payday: date
    weeks_per_period: int
    days_from_period_end_to_payday: int
    is_active: bool


class WorkWeekWrite(BaseModel):
    """Hours actually worked in one workweek."""

    hours: Hours


class PaycheckAmountWrite(BaseModel):
    """The take-home amount expected for one paycheck."""

    net: Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]


class PaycheckAmountRead(BaseModel):
    """A stored take-home amount for one person's paycheck."""

    model_config = ConfigDict(from_attributes=True)

    earner_id: int
    payday: date
    net: Decimal


class WorkWeekRead(BaseModel):
    """Stored hours for one person and workweek."""

    model_config = ConfigDict(from_attributes=True)

    earner_id: int
    week_start: date
    hours: Decimal


SignedMoney = Annotated[Decimal, Field(max_digits=12, decimal_places=2)]


class BalanceCreate(BaseModel):
    """A bank balance reading; includes_same_day_pay is required only when as_of_date is a payday."""

    amount: SignedMoney
    as_of_date: date
    includes_same_day_pay: bool | None = None


class BalanceRead(BaseModel):
    """A stored bank balance reading."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    amount: Decimal
    as_of_date: date
    includes_same_day_pay: bool | None
    recorded_at: datetime
    checked_at: datetime | None


class WeekHoursRead(BaseModel):
    """Hours used for one workweek of a paycheck, and whether they are the person's default."""

    week_start: date
    hours: Decimal
    is_default: bool


class PaycheckRead(BaseModel):
    """One expected paycheck with the numbers behind it."""

    earner_id: int
    earner_name: str
    payday: date
    weeks: list[WeekHoursRead]
    gross: Decimal
    net: Decimal
    calculated_net: Decimal
    net_overridden: bool
    uses_default_hours: bool
    deposited: bool


class WindowRead(BaseModel):
    """One payday-to-payday window: starting balance, money in, bills, and what is left."""

    start: date
    end: date
    starting_balance: Decimal
    incoming: Decimal
    unpaid: Decimal
    pending_withdrawal: Decimal
    overdue: Decimal
    savings: Decimal = Decimal("0.00")
    remaining: Decimal
    paychecks: list[PaycheckRead]
    bills: list[OccurrenceRead]


class PaidSinceRead(BaseModel):
    """A bill marked Paid after the bank balance was entered, which the balance may not include yet."""

    bill_id: int
    name: str
    due_date: date
    amount: Decimal


class SummaryRead(BaseModel):
    """The entered balance, bills marked paid since it that it may not include, and the windows that follow it."""

    balance: BalanceRead
    paid_since_balance: list[PaidSinceRead]
    windows: list[WindowRead]


class UserRead(BaseModel):
    """The signed-in person."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    name: str


class LoginRequest(BaseModel):
    """Email and password from the sign-in form."""

    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=1024)


class PasswordChange(BaseModel):
    """Current password (to confirm it's you) and the new one."""

    current_password: str = Field(min_length=1, max_length=1024)
    new_password: str = Field(min_length=1, max_length=1024)


Apr = Annotated[Decimal, Field(ge=0, le=100, max_digits=5, decimal_places=2)]
Balance = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
FeeMonth = Annotated[int, Field(ge=1, le=12)]


class DebtCreate(BaseModel):
    """A new debt with the balance from its latest statement."""

    name: BillName
    kind: DebtKind
    apr: Apr
    balance: Balance
    balance_as_of: date
    annual_fee: Money | None = None
    annual_fee_month: FeeMonth | None = None
    credit_limit: Money | None = None
    original_balance: Money | None = None
    bill_id: int | None = None
    payments_start: date | None = None


class DebtUpdate(BaseModel):
    """Fields that can be changed on a debt; omitted fields stay as they are, and null clears optional ones."""

    name: BillName | None = None
    kind: DebtKind | None = None
    apr: Apr | None = None
    annual_fee: Money | None = None
    annual_fee_month: FeeMonth | None = None
    credit_limit: Money | None = None
    original_balance: Money | None = None
    bill_id: int | None = None
    payments_start: date | None = None
    paid_off_on: date | None = None
    closed_on: date | None = None


class DebtBalanceCreate(BaseModel):
    """A balance read off a statement."""

    amount: Balance
    as_of_date: date


class DebtBalanceRead(BaseModel):
    """A stored statement balance."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    amount: Decimal
    as_of_date: date
    recorded_at: datetime


class DebtPaymentCreate(BaseModel):
    """A payment made outside the linked bill."""

    amount: Money
    paid_on: date


class DebtPaymentRead(BaseModel):
    """A stored payment made outside the linked bill."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    amount: Decimal
    paid_on: date
    recorded_at: datetime


class DebtRead(BaseModel):
    """A debt as stored, without anything calculated."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    kind: DebtKind
    apr: Decimal
    annual_fee: Decimal | None
    annual_fee_month: int | None
    credit_limit: Decimal | None
    original_balance: Decimal | None
    bill_id: int | None
    payments_start: date | None
    paid_off_on: date | None
    closed_on: date | None


class DebtStatus(DebtRead):
    """A debt with where it stands today and where it's heading at its current payment.

    current_balance is the latest statement minus payments recorded after it, plus estimated interest since
    the statement for loans (balance_is_estimate). Cards don't estimate interest because new purchases
    aren't tracked. monthly_payment comes from the linked bill and is null without one.
    """

    bill_name: str | None
    statement_balance: Decimal
    statement_date: date
    payments_since_statement: Decimal
    estimated_interest: Decimal
    current_balance: Decimal
    balance_is_estimate: bool
    statement_is_stale: bool
    monthly_payment: Decimal | None
    in_repayment: bool
    payment_covers_interest: bool
    payoff_on: date | None
    interest_next_12_months: Decimal
    next_fee_on: date | None
    payment_to_clear_before_fee: Decimal | None
    utilization_percent: Decimal | None
    paid_off_percent: Decimal | None


class PayoffPlanRead(BaseModel):
    """Paying the open debts in one order, rolling each paid-off debt's payment into the next."""

    order: PayoffOrder
    debt_ids: list[int]
    paid_off_on: dict[int, date | None]
    total_interest: Decimal
    total_fees: Decimal
    debt_free_on: date | None


class DebtTotalsRead(BaseModel):
    """Household totals across open debts."""

    total_debt: Decimal
    monthly_payments: Decimal
    interest_next_12_months: Decimal
    fees_next_12_months: Decimal


class DebtOverviewRead(BaseModel):
    """Everything the Debts tab shows: open debts, totals, both payoff orders (with any extra money each
    month), and debts already paid off."""

    today: date
    extra_per_month: Decimal
    debts: list[DebtStatus]
    totals: DebtTotalsRead
    plans: list[PayoffPlanRead]
    paid_off: list[DebtRead]


class SavingsGoalCreate(BaseModel):
    """A new savings goal: what goes in each payday, today's balance, and an optional target."""

    name: BillName
    per_payday: Money
    balance: Balance
    balance_as_of: date
    target_amount: Money | None = None
    target_date: date | None = None


class SavingsGoalUpdate(BaseModel):
    """Fields that can be changed on a goal; null clears the target, and is_active archives it."""

    name: BillName | None = None
    per_payday: Money | None = None
    target_amount: Money | None = None
    target_date: date | None = None
    is_active: bool | None = None


class SavingsBalanceCreate(BaseModel):
    """A balance read off the savings account."""

    amount: Balance
    as_of_date: date


class SavingsGoalStatus(BaseModel):
    """A goal with today's balance and how it's going.

    current_balance is the latest balance entered plus transfers marked Paid – cleared after it.
    reaches_target_on is the payday the target is met at the current amount; per_payday_to_hit_date
    is what each payday would need to be to meet the target by target_date.
    """

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    is_active: bool
    bill_id: int | None
    bill_name: str | None
    per_payday: Decimal | None
    per_month: Decimal | None
    next_transfer_on: date | None
    statement_balance: Decimal
    statement_date: date
    moved_since_statement: Decimal
    current_balance: Decimal
    target_amount: Decimal | None
    target_date: date | None
    progress_percent: Decimal | None
    reaches_target_on: date | None
    per_payday_to_hit_date: Decimal | None
    on_track: bool | None


class SavingsOverviewRead(BaseModel):
    """Active goals with totals, and archived ones."""

    goals: list[SavingsGoalStatus]
    archived: list[SavingsGoalStatus]
    total_saved: Decimal
    per_payday: Decimal
    per_month: Decimal
