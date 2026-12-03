from datetime import date
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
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


def _not_found(what: str, item_id: int) -> HTTPException:
    """404 response for a missing debt, balance or payment."""
    return HTTPException(status.HTTP_404_NOT_FOUND, f"{what} {item_id} not found")


def _invalid(error: Exception) -> HTTPException:
    """422 response explaining why a change was refused."""
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error))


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
    try:
        return service.create_debt(session, data, today)
    except service.InvalidDebt as error:
        raise _invalid(error)


@router.get("/{debt_id}", response_model=DebtRead)
def get_debt(debt_id: int, session: SessionDep):
    """Fetch one debt as stored."""
    try:
        return service.get_debt(session, debt_id)
    except service.DebtNotFound:
        raise _not_found("Debt", debt_id)


@router.patch("/{debt_id}", response_model=DebtRead)
def update_debt(debt_id: int, data: DebtUpdate, session: SessionDep, today: TodayDep):
    """Change some fields of a debt, including marking it paid off or closed."""
    try:
        return service.update_debt(session, debt_id, data, today)
    except service.DebtNotFound:
        raise _not_found("Debt", debt_id)
    except service.InvalidDebt as error:
        raise _invalid(error)


@router.delete("/{debt_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_debt(debt_id: int, session: SessionDep):
    """Permanently delete a debt and its history."""
    try:
        service.delete_debt(session, debt_id)
    except service.DebtNotFound:
        raise _not_found("Debt", debt_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{debt_id}/balances", response_model=list[DebtBalanceRead])
def list_balances(debt_id: int, session: SessionDep):
    """Statement balances, newest first."""
    try:
        return service.get_debt(session, debt_id).balances
    except service.DebtNotFound:
        raise _not_found("Debt", debt_id)


@router.post("/{debt_id}/balances", response_model=DebtBalanceRead, status_code=status.HTTP_201_CREATED)
def add_balance(debt_id: int, data: DebtBalanceCreate, session: SessionDep, today: TodayDep):
    """Record a statement balance."""
    try:
        return service.add_balance(session, debt_id, data, today)
    except service.DebtNotFound:
        raise _not_found("Debt", debt_id)
    except service.InvalidDebt as error:
        raise _invalid(error)


@router.delete("/{debt_id}/balances/{balance_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_balance(debt_id: int, balance_id: int, session: SessionDep):
    """Remove a mistaken statement balance; the last one can't be removed."""
    try:
        service.delete_balance(session, debt_id, balance_id)
    except service.DebtNotFound:
        raise _not_found("Debt", debt_id)
    except service.EntryNotFound:
        raise _not_found("Balance", balance_id)
    except service.InvalidDebt as error:
        raise _invalid(error)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{debt_id}/payments", response_model=list[DebtPaymentRead])
def list_payments(debt_id: int, session: SessionDep):
    """Payments made outside the linked bill, newest first."""
    try:
        return service.get_debt(session, debt_id).payments
    except service.DebtNotFound:
        raise _not_found("Debt", debt_id)


@router.post("/{debt_id}/payments", response_model=DebtPaymentRead, status_code=status.HTTP_201_CREATED)
def add_payment(debt_id: int, data: DebtPaymentCreate, session: SessionDep, today: TodayDep):
    """Record a payment made outside the linked bill."""
    try:
        return service.add_payment(session, debt_id, data, today)
    except service.DebtNotFound:
        raise _not_found("Debt", debt_id)
    except service.InvalidDebt as error:
        raise _invalid(error)


@router.delete("/{debt_id}/payments/{payment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_payment(debt_id: int, payment_id: int, session: SessionDep):
    """Remove a mistaken payment."""
    try:
        service.delete_payment(session, debt_id, payment_id)
    except service.DebtNotFound:
        raise _not_found("Debt", debt_id)
    except service.EntryNotFound:
        raise _not_found("Payment", payment_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
