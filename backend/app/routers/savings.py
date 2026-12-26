from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.clock import get_today
from app.db import get_session
from app.schemas import (
    SavingsBalanceCreate,
    SavingsGoalCreate,
    SavingsGoalUpdate,
    SavingsOverviewRead,
)
from app.services import savings as service
from app.services.household import SettingsNotConfigured

router = APIRouter(prefix="/api/savings", tags=["savings"])
SessionDep = Annotated[Session, Depends(get_session)]
TodayDep = Annotated[date, Depends(get_today)]



@router.get("", response_model=SavingsOverviewRead)
def overview(session: SessionDep, today: TodayDep):
    """Active goals with today's balances and when they reach their targets, totals, and archived goals."""
    return service.build_overview(session, today)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_goal(data: SavingsGoalCreate, session: SessionDep, today: TodayDep) -> dict[str, int]:
    """Add a goal and the bill that moves its amount into savings every household payday."""
    try:
        goal = service.create_goal(session, data, today)
    except SettingsNotConfigured:
        raise HTTPException(status.HTTP_409_CONFLICT, "Add a person in Settings first, so savings know which payday to move on") from None
    return {"id": goal.id, "bill_id": goal.bill_id}


@router.patch("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def update_goal(goal_id: int, data: SavingsGoalUpdate, session: SessionDep, today: TodayDep):
    """Change a goal's name, amount per payday, target, or archive it."""
    service.update_goal(session, goal_id, data, today)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_goal(goal_id: int, session: SessionDep):
    """Delete a goal with its history and transfer bill."""
    service.delete_goal(session, goal_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{goal_id}/balances", status_code=status.HTTP_204_NO_CONTENT)
def add_balance(goal_id: int, data: SavingsBalanceCreate, session: SessionDep, today: TodayDep):
    """Record the balance read off the savings account."""
    service.add_balance(session, goal_id, data, today)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
