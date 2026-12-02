import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from functools import lru_cache

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models import LoginFailure, User, UserSession

MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 128
MAX_FAILURES = 5
LOCKOUT = timedelta(minutes=15)

_hasher = PasswordHasher()


class InvalidCredentials(Exception):
    """The email or password is wrong, or the account is deactivated; deliberately not saying which."""


class TooManyAttempts(Exception):
    """Too many recent failed sign-ins for this email address."""

    def __init__(self, retry_after: timedelta):
        super().__init__(f"locked for {retry_after}")
        self.retry_after = retry_after


class WeakPassword(Exception):
    """A new password does not meet the length rules."""


class UserExists(Exception):
    """An account with this email address already exists."""


class UserNotFound(Exception):
    """No account has this email address."""


def utc_now() -> datetime:
    """The current moment, timezone-aware."""
    return datetime.now(UTC)


def normalize_email(email: str) -> str:
    """Emails are compared case-insensitively and without surrounding spaces."""
    return email.strip().lower()


def check_password_rules(password: str) -> None:
    """Raise WeakPassword unless the password is 12-128 characters; length matters more than character mix."""
    if len(password) < MIN_PASSWORD_LENGTH:
        raise WeakPassword(f"Use at least {MIN_PASSWORD_LENGTH} characters.")
    if len(password) > MAX_PASSWORD_LENGTH:
        raise WeakPassword(f"Use at most {MAX_PASSWORD_LENGTH} characters.")


def hash_password(password: str) -> str:
    """Argon2id hash of a password, with its own random salt."""
    return _hasher.hash(password)


@lru_cache
def _dummy_hash() -> str:
    """A real hash to check against when the email is unknown, so both cases take the same time."""
    return _hasher.hash(secrets.token_urlsafe(16))


def _verify(password_hash: str, password: str) -> bool:
    """Whether the password matches the hash."""
    try:
        return _hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def _token_hash(token: str) -> str:
    """What is stored for a session token: its SHA-256, so the database never holds a usable cookie."""
    return hashlib.sha256(token.encode()).hexdigest()


def create_user(session: Session, email: str, name: str, password: str) -> User:
    """Add an account; raises UserExists or WeakPassword."""
    check_password_rules(password)
    email = normalize_email(email)
    if session.scalar(select(User.id).where(User.email == email)) is not None:
        raise UserExists(email)
    user = User(email=email, name=name.strip(), password_hash=hash_password(password))
    session.add(user)
    session.commit()
    return user


def set_password(session: Session, email: str, password: str) -> User:
    """Replace a forgotten password from the command line and sign that person out everywhere."""
    check_password_rules(password)
    user = session.scalar(select(User).where(User.email == normalize_email(email)))
    if user is None:
        raise UserNotFound(email)
    user.password_hash = hash_password(password)
    session.execute(delete(UserSession).where(UserSession.user_id == user.id))
    session.commit()
    return user


def authenticate(session: Session, email: str, password: str, now: datetime) -> User:
    """Check a sign-in, locking an email address out for 15 minutes after 5 failures in a row."""
    email = normalize_email(email)
    window_start = now - LOCKOUT
    failures, oldest = session.execute(
        select(func.count(), func.min(LoginFailure.failed_at)).where(
            LoginFailure.email == email, LoginFailure.failed_at > window_start
        )
    ).one()
    if failures >= MAX_FAILURES:
        raise TooManyAttempts(oldest + LOCKOUT - now)

    user = session.scalar(select(User).where(User.email == email))
    matches = _verify(user.password_hash if user else _dummy_hash(), password)
    if user is None or not matches or not user.is_active:
        session.add(LoginFailure(email=email, failed_at=now))
        session.commit()
        raise InvalidCredentials

    session.execute(delete(LoginFailure).where(LoginFailure.email == email))
    if _hasher.check_needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)
    session.commit()
    return user


def start_session(session: Session, user: User, now: datetime, days: int) -> str:
    """Create a session and return its token for the cookie, clearing out expired sessions too."""
    session.execute(delete(UserSession).where(UserSession.expires_at <= now))
    session.execute(delete(LoginFailure).where(LoginFailure.failed_at <= now - LOCKOUT))
    token = secrets.token_urlsafe(32)
    expires_at = now + timedelta(days=days)
    session.add(UserSession(user_id=user.id, token_hash=_token_hash(token), expires_at=expires_at))
    session.commit()
    return token


def user_for_token(session: Session, token: str | None, now: datetime) -> User | None:
    """The active user a session token belongs to, or None if it is missing, unknown or expired."""
    if not token:
        return None
    return session.scalar(
        select(User)
        .join(UserSession)
        .where(
            UserSession.token_hash == _token_hash(token),
            UserSession.expires_at > now,
            User.is_active.is_(True),
        )
    )


def end_session(session: Session, token: str | None) -> None:
    """Sign out one browser; a missing or unknown token is not an error."""
    if token:
        session.execute(delete(UserSession).where(UserSession.token_hash == _token_hash(token)))
        session.commit()


def change_password(session: Session, user: User, current: str, new: str, keep_token: str) -> None:
    """Change your own password after confirming the current one, and sign out every other browser."""
    if not _verify(user.password_hash, current):
        raise InvalidCredentials
    check_password_rules(new)
    user.password_hash = hash_password(new)
    session.execute(
        delete(UserSession).where(
            UserSession.user_id == user.id, UserSession.token_hash != _token_hash(keep_token)
        )
    )
    session.commit()
