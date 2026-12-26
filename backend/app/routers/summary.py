from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.clock import get_today
from app.db import get_session
from app.schemas import BalanceCreate, BalanceRead, SummaryRead
from app.services import balances, summary
from app.services.household import SettingsNotConfigured

router = APIRouter(prefix="/api", tags=["balance & summary"])
SessionDep = Annotated[Session, Depends(get_session)]


@router.post("/balances", response_model=BalanceRead, status_code=status.HTTP_201_CREATED)
def record_balance(
    data: BalanceCreate, session: SessionDep, today: Annotated[date, Depends(get_today)]
):
    """Save a bank balance reading; on a payday, say whether that day's pay is already included."""
    return balances.record_balance(session, data, today)


@router.post("/balances/{balance_id}/confirm", response_model=BalanceRead)
def confirm_balance(balance_id: int, session: SessionDep):
    """Say the balance already includes the bills marked paid since it was entered, so they stop being listed."""
    return balances.confirm_balance(session, balance_id)


@router.get("/summary", response_model=SummaryRead)
def get_summary(
    session: SessionDep,
    today: Annotated[date, Depends(get_today)],
    windows: Annotated[int, Query(ge=1, le=26)] = 6,
):
    """Payday-to-payday windows projected forward from the current balance."""
    try:
        return summary.build_summary(session, windows, today)
    except SettingsNotConfigured:
        raise HTTPException(status.HTTP_409_CONFLICT, "Set up household settings first") from None
    except balances.NoBalanceRecorded:
        raise HTTPException(status.HTTP_409_CONFLICT, "Enter a bank balance first") from None
