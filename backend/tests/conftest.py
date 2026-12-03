import os
from collections.abc import Callable, Iterator
from datetime import date
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from argon2 import PasswordHasher
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.clock import get_today
from app.config import get_settings
from app.db import get_session
from app.main import create_app
from app.models import User
from app.security import require_user
from app.services import auth

TEST_TODAY = date(2026, 11, 30)
TEST_USER = User(id=0, email="test@example.com", name="Test", password_hash="unused")
ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


def _run_migrations(engine: Engine, revision: str, upgrade: bool) -> None:
    """Run Alembic up or down on the given engine instead of the app's configured database."""
    config = Config(str(ALEMBIC_INI))
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        if upgrade:
            command.upgrade(config, revision)
        else:
            command.downgrade(config, revision)


def _database_unavailable(reason: str) -> None:
    """Skip database tests locally, but fail them when REQUIRE_TEST_DATABASE is set (as it is in CI)."""
    if os.environ.get("REQUIRE_TEST_DATABASE"):
        pytest.fail(reason, pytrace=False)
    pytest.skip(reason)


@pytest.fixture(scope="session")
def db_engine() -> Iterator[Engine]:
    """Engine for the test database, rebuilt from scratch with migrations once per test run."""
    url = get_settings().test_database_url
    if not url:
        _database_unavailable("TEST_DATABASE_URL is not set")

    engine = create_engine(url)
    try:
        engine.connect().close()
    except OperationalError:
        _database_unavailable("test database is unreachable; start it with `npm run dev` or `npm run setup`")

    _run_migrations(engine, "base", upgrade=False)
    _run_migrations(engine, "head", upgrade=True)
    yield engine
    engine.dispose()


@pytest.fixture
def migrate_to(db_engine: Engine) -> Iterator[Callable[[str], None]]:
    """Move the test database up or down to a revision; it goes back to head afterwards."""

    def move(revision: str) -> None:
        with db_engine.connect() as connection:
            current = connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
        _run_migrations(db_engine, revision, upgrade=revision == "head" or (current or "") < revision)

    yield move
    _run_migrations(db_engine, "head", upgrade=True)


@pytest.fixture
def db_session(db_engine: Engine) -> Iterator[Session]:
    """Session whose changes, including commits, are rolled back after each test."""
    with db_engine.connect() as connection:
        transaction = connection.begin()
        session = Session(
            bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False
        )
        try:
            yield session
        finally:
            session.close()
            transaction.rollback()


def _test_app(db_session: Session) -> FastAPI:
    """The app wired to the rolled-back test session and the pinned test date."""
    app = create_app()
    app.dependency_overrides[get_session] = lambda: db_session
    app.dependency_overrides[get_today] = lambda: TEST_TODAY
    return app


@pytest.fixture
def client(db_session: Session) -> Iterator[TestClient]:
    """API client that is already signed in, for testing everything behind the login."""
    app = _test_app(db_session)
    app.dependency_overrides[require_user] = lambda: TEST_USER
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def public_client(db_session: Session) -> Iterator[TestClient]:
    """API client with no one signed in, for testing sign-in itself and that private routes are locked."""
    with TestClient(_test_app(db_session)) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def fast_password_hashing(monkeypatch):
    """Same Argon2id algorithm with tiny cost settings, so tests aren't slowed by deliberately slow hashing."""
    monkeypatch.setattr(auth, "_hasher", PasswordHasher(time_cost=1, memory_cost=1024, parallelism=1))
    auth._dummy_hash.cache_clear()
