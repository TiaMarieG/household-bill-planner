from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.errors import Invalid, NotFound, check_not_future
from app.models import BalanceSnapshot
from app.schemas import BalanceCreate
from app.services.earners import list_earners


class NoBalanceRecorded(Exception):
    """Raised when a balance is needed but none has been entered yet."""


class BalanceNotFound(NotFound):
    """Raised when a balance id does not exist."""

    what = "Balance"


class InvalidBalance(Invalid):
    """Raised when a balance reading is missing information or cannot be right."""


def record_balance(session: Session, data: BalanceCreate, today: date) -> BalanceSnapshot:
    """Save a balance reading, requiring an answer about same-day pay only when it is a payday."""
    check_not_future(data.as_of_date, today, "as_of_date cannot be in the future")

    paid_today = [e.name for e in list_earners(session) if e.schedule().is_payday(data.as_of_date)]
    if paid_today and data.includes_same_day_pay is None:
        raise InvalidBalance(
            f"{data.as_of_date} is a payday for {', '.join(paid_today)}; "
            "set includes_same_day_pay to say whether that pay is already in this balance"
        )

    snapshot = BalanceSnapshot(
        amount=data.amount,
        as_of_date=data.as_of_date,
        includes_same_day_pay=data.includes_same_day_pay if paid_today else None,
        recorded_at=func.clock_timestamp(),
    )
    session.add(snapshot)
    session.commit()
    session.refresh(snapshot)
    return snapshot


def latest_balance(session: Session) -> BalanceSnapshot:
    """The reading with the latest as-of date (newest entry wins ties), or NoBalanceRecorded."""
    snapshot = session.scalars(
        select(BalanceSnapshot)
        .order_by(BalanceSnapshot.as_of_date.desc(), BalanceSnapshot.id.desc())
        .limit(1)
    ).first()
    if snapshot is None:
        raise NoBalanceRecorded
    return snapshot


def list_balances(session: Session, limit: int) -> list[BalanceSnapshot]:
    """Most recent readings first."""
    return list(
        session.scalars(
            select(BalanceSnapshot)
            .order_by(BalanceSnapshot.as_of_date.desc(), BalanceSnapshot.id.desc())
            .limit(limit)
        )
    )


def confirm_balance(session: Session, balance_id: int) -> BalanceSnapshot:
    """Record that this balance already includes every bill marked paid since it was entered."""
    snapshot = session.get(BalanceSnapshot, balance_id)
    if snapshot is None:
        raise BalanceNotFound(balance_id)
    snapshot.checked_at = func.clock_timestamp()
    session.commit()
    session.refresh(snapshot)
    return snapshot


def delete_balance(session: Session, balance_id: int) -> None:
    """Remove a mistaken reading; the previous one becomes current again."""
    snapshot = session.get(BalanceSnapshot, balance_id)
    if snapshot is None:
        raise BalanceNotFound(balance_id)
    session.delete(snapshot)
    session.commit()
