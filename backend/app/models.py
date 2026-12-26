from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Numeric,
    String,
    UniqueConstraint,
    false,
    func,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base
from app.domain import pay
from app.domain.budget import BillStatus
from app.domain.debt import DebtKind, DebtTerms
from app.domain.recurrence import Frequency, RecurrenceRule, occurrences_between


def _enum_column(enum_class: type) -> Enum:
    """Store an enum as its lowercase value in a VARCHAR with a CHECK constraint."""
    return Enum(
        enum_class,
        native_enum=False,
        create_constraint=True,
        length=20,
        values_callable=lambda members: [member.value for member in members],
    )


class Bill(Base):
    """A recurring (or one-time) bill and the rule that decides its due dates.

    schedule_from is where the current schedule takes over after a change; earlier due dates are the ones kept
    as rows. It is null while the bill still has its original schedule.
    """

    __tablename__ = "bills"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint("interval_count >= 1", name="interval_positive"),
        CheckConstraint("until_date IS NULL OR until_date >= anchor_date", name="until_after_anchor"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    frequency: Mapped[Frequency] = mapped_column(_enum_column(Frequency))
    interval_count: Mapped[int] = mapped_column(default=1, server_default="1")
    anchor_date: Mapped[date]
    until_date: Mapped[date | None]
    schedule_from: Mapped[date | None]
    payment_url: Mapped[str | None] = mapped_column(String(500))
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())
    autopay: Mapped[bool] = mapped_column(default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    savings_goal: Mapped["SavingsGoal | None"] = relationship(back_populates="bill", uselist=False)
    occurrences: Mapped[list["BillOccurrence"]] = relationship(
        back_populates="bill", cascade="all, delete-orphan", passive_deletes=True
    )

    @property
    def savings_goal_id(self) -> int | None:
        """The savings goal this bill moves money into each payday, if it is a savings transfer."""
        return self.savings_goal.id if self.savings_goal is not None else None

    def rule(self) -> RecurrenceRule:
        """Build the domain recurrence rule from this bill's stored schedule."""
        return RecurrenceRule(self.frequency, self.anchor_date, self.interval_count, self.until_date)

    def scheduled_between(self, start: date, end: date) -> list[date]:
        """Due dates the current schedule gives within start..end; dates kept from an older schedule aren't included."""
        first = max(start, self.schedule_from) if self.schedule_from is not None else start
        return occurrences_between(self.rule(), first, end) if first <= end else []

    def default_status(self, due_date: date, today: date) -> BillStatus:
        """Status of a due date nobody has marked: autopay dates become pending on the day the bank pays them."""
        return BillStatus.PAID_PENDING if self.autopay and due_date <= today else BillStatus.UNPAID


class BillOccurrence(Base):
    """Status, one-off amount and one-off day for a single due date of a bill.

    due_date is the day the bill's schedule gives, which identifies the row; moved_to is the day it is due
    instead, if it was moved. Rows exist only for due dates that differ from the bill's defaults; every other
    due date is generated from the bill's recurrence rule. A null status means nobody has set one, so the
    bill's default applies. cleared_at is when a date was marked cleared.

    kept_amount is set when the bill was changed after this date was paid: the date stays exactly as it was, with
    this as its usual amount, even if the new schedule no longer includes it.
    """

    __tablename__ = "bill_occurrences"
    __table_args__ = (
        UniqueConstraint("bill_id", "due_date", name="uq_bill_occurrences_bill_id_due_date"),
        CheckConstraint(
            "amount_override IS NULL OR amount_override > 0", name="amount_override_positive"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    bill_id: Mapped[int] = mapped_column(ForeignKey("bills.id", ondelete="CASCADE"))
    due_date: Mapped[date]
    moved_to: Mapped[date | None]
    status: Mapped[BillStatus | None] = mapped_column(_enum_column(BillStatus))
    amount_override: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    kept_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    cleared_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    bill: Mapped[Bill] = relationship(back_populates="occurrences")


class HouseholdSettings(Base):
    """The single row of household-wide settings: the payday cycle that defines budget weeks.

    follows_earner_id names the person whose payday the weeks follow; their schedule is copied into
    budget_anchor_payday and budget_weeks_per_period. It is null when the weeks use a payday of their own.
    """

    __tablename__ = "household_settings"
    __table_args__ = (
        CheckConstraint("id = 1", name="single_row"),
        CheckConstraint("budget_weeks_per_period >= 1", name="weeks_positive"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False, default=1)
    budget_anchor_payday: Mapped[date]
    budget_weeks_per_period: Mapped[int] = mapped_column(default=1, server_default="1")
    follows_earner_id: Mapped[int | None] = mapped_column(ForeignKey("earners.id", ondelete="SET NULL"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    def schedule(self) -> pay.PaySchedule:
        """The payday cycle used to split time into payday-to-payday budget windows."""
        return pay.PaySchedule(
            anchor_payday=self.budget_anchor_payday, weeks_per_period=self.budget_weeks_per_period
        )


class Earner(Base):
    """One person's pay settings and pay schedule."""

    __tablename__ = "earners"
    __table_args__ = (
        CheckConstraint(
            "withholding_percent >= 0 AND withholding_percent < 100", name="withholding_range"
        ),
        CheckConstraint(
            "(pay_type = 'hourly' AND COALESCE(hourly_rate, 0) > 0)"
            " OR (pay_type = 'salary' AND COALESCE(annual_salary, 0) > 0)",
            name="pay_matches_type",
        ),
        CheckConstraint(
            "default_weekly_hours >= 0 AND default_weekly_hours <= 168", name="default_hours_range"
        ),
        CheckConstraint("overtime_threshold_hours > 0", name="overtime_threshold_positive"),
        CheckConstraint("overtime_multiplier >= 1", name="overtime_multiplier_min"),
        CheckConstraint("weeks_per_period >= 1", name="weeks_positive"),
        CheckConstraint("days_from_period_end_to_payday >= 0", name="payday_lag_non_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(50))
    pay_type: Mapped[pay.PayType] = mapped_column(_enum_column(pay.PayType))
    hourly_rate: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    annual_salary: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    withholding_percent: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    default_weekly_hours: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), default=Decimal("40"), server_default="40"
    )
    overtime_threshold_hours: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), default=Decimal("40"), server_default="40"
    )
    overtime_multiplier: Mapped[Decimal] = mapped_column(
        Numeric(4, 2), default=Decimal("1.5"), server_default="1.5"
    )
    anchor_payday: Mapped[date]
    weeks_per_period: Mapped[int] = mapped_column(default=1, server_default="1")
    days_from_period_end_to_payday: Mapped[int] = mapped_column(default=6, server_default="6")
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    work_weeks: Mapped[list["WorkWeek"]] = relationship(
        back_populates="earner", cascade="all, delete-orphan", passive_deletes=True
    )
    paycheck_amounts: Mapped[list["PaycheckAmount"]] = relationship(
        back_populates="earner", cascade="all, delete-orphan", passive_deletes=True
    )

    def schedule(self) -> pay.PaySchedule:
        """This person's pay cycle."""
        return pay.PaySchedule(
            anchor_payday=self.anchor_payday,
            weeks_per_period=self.weeks_per_period,
            days_from_period_end_to_payday=self.days_from_period_end_to_payday,
        )

    def to_domain(self) -> pay.Earner:
        """Convert to the domain object used for pay calculations, validating it on the way."""
        return pay.Earner(
            name=self.name,
            pay_type=self.pay_type,
            schedule=self.schedule(),
            withholding_rate=self.withholding_percent / 100,
            hourly_rate=self.hourly_rate or Decimal("0"),
            annual_salary=self.annual_salary or Decimal("0"),
            overtime_threshold_hours=self.overtime_threshold_hours,
            overtime_multiplier=self.overtime_multiplier,
        )


class WorkWeek(Base):
    """Actual hours one person worked in one workweek; weeks without a row use their default hours."""

    __tablename__ = "work_weeks"
    __table_args__ = (
        UniqueConstraint("earner_id", "week_start", name="uq_work_weeks_earner_id_week_start"),
        CheckConstraint("hours >= 0 AND hours <= 168", name="hours_range"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    earner_id: Mapped[int] = mapped_column(ForeignKey("earners.id", ondelete="CASCADE"))
    week_start: Mapped[date]
    hours: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    earner: Mapped[Earner] = relationship(back_populates="work_weeks")


class PaycheckAmount(Base):
    """A take-home amount someone expects for one paycheck, replacing the one calculated from hours and pay."""

    __tablename__ = "paycheck_amounts"
    __table_args__ = (
        UniqueConstraint("earner_id", "payday", name="uq_paycheck_amounts_earner_id_payday"),
        CheckConstraint("net >= 0", name="net_not_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    earner_id: Mapped[int] = mapped_column(ForeignKey("earners.id", ondelete="CASCADE"))
    payday: Mapped[date]
    net: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    earner: Mapped[Earner] = relationship(back_populates="paycheck_amounts")


class BalanceSnapshot(Base):
    """A bank balance as of a given date; the most recent one is the current balance.

    checked_at is when someone last said the balance already includes the bills marked paid since it was entered.
    """

    __tablename__ = "balance_snapshots"

    id: Mapped[int] = mapped_column(primary_key=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    as_of_date: Mapped[date] = mapped_column(index=True)
    includes_same_day_pay: Mapped[bool | None]
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    @property
    def checked_since(self) -> datetime:
        """The moment after which bills marked paid aren't yet known to be in this balance."""
        return max(self.recorded_at, self.checked_at) if self.checked_at else self.recorded_at


class User(Base):
    """A person who can sign in. Accounts are created from the command line; there is no public sign-up."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("email = lower(trim(email)) AND email LIKE '%_@_%'", name="email_normalized"),
        CheckConstraint("length(trim(name)) > 0", name="name_not_blank"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(60))
    password_hash: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    sessions: Mapped[list["UserSession"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )


class UserSession(Base):
    """A signed-in browser. Only a SHA-256 hash of its token is stored, so a leaked row can't sign anyone in."""

    __tablename__ = "sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    user: Mapped[User] = relationship(back_populates="sessions")


class LoginFailure(Base):
    """One failed sign-in for an email address (known or not), used to slow down password guessing."""

    __tablename__ = "login_failures"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), index=True)
    failed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Debt(Base):
    """A credit card or loan being paid down, optionally linked to the bill that pays it."""

    __tablename__ = "debts"
    __table_args__ = (
        CheckConstraint("apr >= 0 AND apr <= 100", name="apr_in_range"),
        CheckConstraint("annual_fee IS NULL OR annual_fee > 0", name="annual_fee_positive"),
        CheckConstraint(
            "(annual_fee IS NULL) = (annual_fee_month IS NULL)", name="annual_fee_has_month"
        ),
        CheckConstraint(
            "annual_fee_month IS NULL OR annual_fee_month BETWEEN 1 AND 12", name="annual_fee_month_valid"
        ),
        CheckConstraint("credit_limit IS NULL OR credit_limit > 0", name="credit_limit_positive"),
        CheckConstraint("original_balance IS NULL OR original_balance > 0", name="original_balance_positive"),
        CheckConstraint(
            "kind = 'credit_card' OR (annual_fee IS NULL AND credit_limit IS NULL)", name="loan_has_no_card_fields"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    kind: Mapped[DebtKind] = mapped_column(_enum_column(DebtKind))
    apr: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    annual_fee: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    annual_fee_month: Mapped[int | None]
    credit_limit: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    original_balance: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    bill_id: Mapped[int | None] = mapped_column(ForeignKey("bills.id", ondelete="SET NULL"), unique=True)
    payments_start: Mapped[date | None]
    paid_off_on: Mapped[date | None]
    closed_on: Mapped[date | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    bill: Mapped[Bill | None] = relationship()
    balances: Mapped[list["DebtBalance"]] = relationship(
        back_populates="debt",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="(DebtBalance.as_of_date.desc(), DebtBalance.id.desc())",
    )
    payments: Mapped[list["DebtPayment"]] = relationship(
        back_populates="debt",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="(DebtPayment.paid_on.desc(), DebtPayment.id.desc())",
    )

    def terms(self, balance: Decimal, monthly_payment: Decimal) -> DebtTerms:
        """The domain view of this debt for payoff math, at a given balance and monthly payment."""
        return DebtTerms(
            id=self.id,
            name=self.name,
            balance=balance,
            apr=self.apr,
            monthly_payment=monthly_payment,
            annual_fee=self.annual_fee or Decimal("0.00"),
            fee_month=self.annual_fee_month,
            payments_start=self.payments_start,
        )


class DebtBalance(Base):
    """A balance read off a statement. The newest one is the starting point for the current balance."""

    __tablename__ = "debt_balances"
    __table_args__ = (CheckConstraint("amount >= 0", name="amount_not_negative"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    debt_id: Mapped[int] = mapped_column(ForeignKey("debts.id", ondelete="CASCADE"), index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    as_of_date: Mapped[date]
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    debt: Mapped[Debt] = relationship(back_populates="balances")


class DebtPayment(Base):
    """A payment made outside the linked bill, such as a lump sum or a debt with no bill."""

    __tablename__ = "debt_payments"
    __table_args__ = (CheckConstraint("amount > 0", name="amount_positive"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    debt_id: Mapped[int] = mapped_column(ForeignKey("debts.id", ondelete="CASCADE"), index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    paid_on: Mapped[date]
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    debt: Mapped[Debt] = relationship(back_populates="payments")


class SavingsGoal(Base):
    """Money set aside each payday toward a goal, moved by a savings-transfer bill made for it."""

    __tablename__ = "savings_goals"
    __table_args__ = (
        CheckConstraint("target_amount IS NULL OR target_amount > 0", name="target_amount_positive"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    bill_id: Mapped[int | None] = mapped_column(ForeignKey("bills.id", ondelete="SET NULL"), unique=True)
    target_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    target_date: Mapped[date | None]
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    bill: Mapped[Bill | None] = relationship(back_populates="savings_goal")
    balances: Mapped[list["SavingsBalance"]] = relationship(
        back_populates="goal",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="(SavingsBalance.as_of_date.desc(), SavingsBalance.id.desc())",
    )


class SavingsBalance(Base):
    """A savings balance read off the account; transfers moved after it are added on top."""

    __tablename__ = "savings_balances"
    __table_args__ = (CheckConstraint("amount >= 0", name="amount_not_negative"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    goal_id: Mapped[int] = mapped_column(ForeignKey("savings_goals.id", ondelete="CASCADE"), index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    as_of_date: Mapped[date]
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    goal: Mapped[SavingsGoal] = relationship(back_populates="balances")
