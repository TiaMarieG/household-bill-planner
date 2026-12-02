from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import User
from app.services import auth

SESSION_COOKIE = "session"


def session_token(request: Request) -> str | None:
    """The sign-in token from this request's cookie, if any."""
    return request.cookies.get(SESSION_COOKIE)


def require_user(
    session: Annotated[Session, Depends(get_session)],
    token: Annotated[str | None, Depends(session_token)],
) -> User:
    """FastAPI dependency for every private route: the signed-in user, or 401."""
    user = auth.user_for_token(session, token, auth.utc_now())
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to continue")
    return user
