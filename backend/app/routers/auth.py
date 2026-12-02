import math
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_session
from app.models import User
from app.schemas import LoginRequest, PasswordChange, UserRead
from app.security import SESSION_COOKIE, require_user, session_token
from app.services import auth

router = APIRouter(prefix="/api/auth", tags=["auth"])
SessionDep = Annotated[Session, Depends(get_session)]
TokenDep = Annotated[str | None, Depends(session_token)]
UserDep = Annotated[User, Depends(require_user)]


@router.post("/login", response_model=UserRead)
def login(data: LoginRequest, response: Response, session: SessionDep):
    """Sign in with email and password; sets an HttpOnly session cookie."""
    now = auth.utc_now()
    try:
        user = auth.authenticate(session, data.email, data.password, now)
    except auth.TooManyAttempts as error:
        minutes = max(1, math.ceil(error.retry_after.total_seconds() / 60))
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Too many failed sign-ins. Try again in {minutes} minute{'s' if minutes != 1 else ''}.",
            headers={"Retry-After": str(minutes * 60)},
        )
    except auth.InvalidCredentials:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email or password is incorrect.")

    settings = get_settings()
    response.set_cookie(
        SESSION_COOKIE,
        auth.start_session(session, user, now, settings.session_days),
        max_age=settings.session_days * 86_400,
        path="/api",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(session: SessionDep, token: TokenDep):
    """Sign out this browser; safe to call when already signed out."""
    auth.end_session(session, token)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    response.delete_cookie(
        SESSION_COOKIE, path="/api", httponly=True, secure=get_settings().cookie_secure, samesite="lax"
    )
    return response


@router.get("/me", response_model=UserRead)
def me(user: UserDep):
    """Who is signed in; 401 when nobody is."""
    return user


@router.put("/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(data: PasswordChange, user: UserDep, session: SessionDep, token: TokenDep):
    """Change your password; every other browser signed in to your account is signed out."""
    try:
        auth.change_password(session, user, data.current_password, data.new_password, keep_token=token)
    except auth.InvalidCredentials:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Current password is incorrect.")
    except auth.WeakPassword as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"New password: {error}")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
