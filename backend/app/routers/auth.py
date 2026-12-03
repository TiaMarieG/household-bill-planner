import math
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.db import get_session
from app.models import User
from app.schemas import LoginRequest, PasswordChange, UserRead
from app.security import SESSION_COOKIE, require_user, session_token
from app.seed import DEMO_EMAIL, ensure_demo_user
from app.services import auth

router = APIRouter(prefix="/api/auth", tags=["auth"])
SessionDep = Annotated[Session, Depends(get_session)]
TokenDep = Annotated[str | None, Depends(session_token)]
UserDep = Annotated[User, Depends(require_user)]
SettingsDep = Annotated[Settings, Depends(get_settings)]


def _start_session(response: Response, session: Session, user: User, settings: Settings) -> None:
    """Create a session and send its token as an HttpOnly cookie scoped to the API."""
    response.set_cookie(
        SESSION_COOKIE,
        auth.start_session(session, user, auth.utc_now(), settings.session_days),
        max_age=settings.session_days * 86_400,
        path="/api",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )


@router.post("/login", response_model=UserRead)
def login(data: LoginRequest, response: Response, session: SessionDep, settings: SettingsDep):
    """Sign in with email and password; sets an HttpOnly session cookie."""
    try:
        user = auth.authenticate(session, data.email, data.password, auth.utc_now())
    except auth.TooManyAttempts as error:
        minutes = max(1, math.ceil(error.retry_after.total_seconds() / 60))
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Too many failed sign-ins. Try again in {minutes} minute{'s' if minutes != 1 else ''}.",
            headers={"Retry-After": str(minutes * 60)},
        ) from None
    except auth.InvalidCredentials:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email or password is incorrect.") from None

    _start_session(response, session, user, settings)
    return user


@router.post("/demo", response_model=UserRead)
def demo_sign_in(response: Response, session: SessionDep, settings: SettingsDep):
    """On the demo site only, sign in as the sample-data account without a password; 404 everywhere else."""
    if not settings.demo_mode:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not Found")
    ensure_demo_user(session)
    session.commit()
    user = session.scalar(select(User).where(User.email == DEMO_EMAIL))
    _start_session(response, session, user, settings)
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(session: SessionDep, token: TokenDep, settings: SettingsDep):
    """Sign out this browser; safe to call when already signed out."""
    auth.end_session(session, token)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    response.delete_cookie(
        SESSION_COOKIE, path="/api", httponly=True, secure=settings.cookie_secure, samesite="lax"
    )
    return response


@router.get("/me", response_model=UserRead)
def me(user: UserDep):
    """Who is signed in; 401 when nobody is."""
    return user


@router.put("/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    data: PasswordChange, user: UserDep, session: SessionDep, token: TokenDep, settings: SettingsDep
):
    """Change your password; every other browser signed in to your account is signed out."""
    if settings.demo_mode:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Password changes are turned off in the demo.")
    try:
        auth.change_password(session, user, data.current_password, data.new_password, keep_token=token)
    except auth.InvalidCredentials:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Current password is incorrect.") from None
    except auth.WeakPassword as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"New password: {error}") from None
    return Response(status_code=status.HTTP_204_NO_CONTENT)
