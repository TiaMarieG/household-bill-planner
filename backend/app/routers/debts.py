from datetime import date
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.clock import get_today
from app.db import get_session
from app.schemas import (
    DebtBalanceCreate,
    DebtBalanceRead,
    DebtCreate,
    DebtOverviewRead,
    DebtPaymentCreate,
    DebtPaymentRead,
    DebtRead,
    DebtUpdate,
)
from app.services import debts as service

router = APIRouter(prefix="/api/debts", tags=["debts"])
SessionDep = Annotated[Session, Depends(get_session)]
TodayDep = Annotated[date, Depends(get_today)]




@router.get("/overview", response_model=DebtOverviewRead)
def overview(
    session: SessionDep,
    today: TodayDep,
    extra: Annotated[Decimal, Query(ge=0, le=1_000_000, max_digits=9, decimal_places=2)] = Decimal("0.00"),
):
    """Open debts with today's balances and payoff estimates, totals, both payoff orders, and paid-off debts.

    extra is money added each month beyond the debts' own payments, to see how much sooner each order finishes.
    """
    return service.build_overview(session, today, extra)


@router.post("", response_model=DebtRead, status_code=status.HTTP_201_CREATED)
def create_debt(data: DebtCreate, session: SessionDep, today: TodayDep):
    """Add a debt with the balance from its latest statement."""
    return service.create_debt(session, data, today)


@router.get("/{debt_id}", response_model=DebtRead)
def get_debt(debt_id: int, session: SessionDep):
    """Fetch one debt as stored."""
    return service.get_debt(session, debt_id)


@router.patch("/{debt_id}", response_model=DebtRead)
def update_debt(debt_id: int, data: DebtUpdate, session: SessionDep, today: TodayDep):
    """Change some fields of a debt, including marking it paid off or closed."""
    return service.update_debt(session, debt_id, data, today)


@router.delete("/{debt_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_debt(debt_id: int, session: SessionDep):
    """Permanently delete a debt and its history."""
    service.delete_debt(session, debt_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{debt_id}/balances", response_model=list[DebtBalanceRead])
def list_balances(debt_id: int, session: SessionDep):
    """Statement balances, newest first."""
    return service.get_debt(session, debt_id).balances


@router.post("/{debt_id}/balances", response_model=DebtBalanceRead, status_code=status.HTTP_201_CREATED)
def add_balance(debt_id: int, data: DebtBalanceCreate, session: SessionDep, today: TodayDep):
    """Record a statement balance."""
    return service.add_balance(session, debt_id, data, today)


@router.delete("/{debt_id}/balances/{balance_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_balance(debt_id: int, balance_id: int, session: SessionDep):
    """Remove a mistaken statement balance; the last one can't be removed."""
    service.delete_balance(session, debt_id, balance_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{debt_id}/payments", response_model=list[DebtPaymentRead])
def list_payments(debt_id: int, session: SessionDep):
    """Payments made outside the linked bill, newest first."""
    return service.get_debt(session, debt_id).payments


@router.post("/{debt_id}/payments", response_model=DebtPaymentRead, status_code=status.HTTP_201_CREATED)
def add_payment(debt_id: int, data: DebtPaymentCreate, session: SessionDep, today: TodayDep):
    """Record a payment made outside the linked bill."""
    return service.add_payment(session, debt_id, data, today)


@router.delete("/{debt_id}/payments/{payment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_payment(debt_id: int, payment_id: int, session: SessionDep):
    """Remove a mistaken payment."""
    service.delete_payment(session, debt_id, payment_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
