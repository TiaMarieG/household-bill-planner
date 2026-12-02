import pytest
from sqlalchemy import select
from sqlalchemy.pool import NullPool

from app.config import Settings, get_settings
from app.db import engine_options
from app.models import User
from app.seed import DEMO_EMAIL
from app.services import auth


def settings(**values) -> Settings:
    return Settings(_env_file=None, database_url="postgresql+psycopg://unused", **values)


@pytest.fixture
def demo_site(public_client):
    """The app configured as the public demo site."""
    public_client.app.dependency_overrides[get_settings] = lambda: settings(app_env="demo", demo_mode=True)
    return public_client


def test_demo_sign_in_does_not_exist_on_the_private_site(public_client):
    assert public_client.post("/api/auth/demo").status_code == 404
    assert public_client.get("/api/health").json()["demo"] is False


def test_demo_site_says_so_in_health(demo_site):
    assert demo_site.get("/api/health").json() == {"status": "ok", "env": "demo", "demo": True}


def test_demo_sign_in_needs_no_password_and_creates_the_account_if_needed(demo_site, db_session):
    response = demo_site.post("/api/auth/demo")

    assert response.status_code == 200
    assert response.json()["email"] == DEMO_EMAIL
    assert "Secure" in response.headers["set-cookie"]
    assert db_session.scalars(select(User.email)).all() == [DEMO_EMAIL]


def test_demo_sign_in_reuses_the_seeded_account(demo_site, db_session):
    demo_site.post("/api/auth/demo")
    demo_site.post("/api/auth/demo")

    assert len(db_session.scalars(select(User)).all()) == 1


def test_demo_visitors_cannot_change_the_password(demo_site, db_session):
    demo_site.post("/api/auth/demo")
    demo_site.cookies.set("session", _token_for_demo(demo_site, db_session), path="/api")

    response = demo_site.put(
        "/api/auth/password",
        json={"current_password": "sample-data-only", "new_password": "a brand new passphrase"},
    )

    assert response.status_code == 403
    assert response.json() == {"detail": "Password changes are turned off in the demo."}


def _token_for_demo(client, db_session) -> str:
    """A session token for the demo account; the test client won't resend a Secure cookie over plain http."""
    user = db_session.scalar(select(User).where(User.email == DEMO_EMAIL))
    return auth.start_session(db_session, user, auth.utc_now(), days=1)


def test_private_site_cannot_turn_on_demo_mode():
    with pytest.raises(ValueError, match="DEMO_MODE must be off when APP_ENV is production"):
        settings(app_env="production", demo_mode=True)


NEON = "u:p@ep-x-pooler.us-east-2.aws.neon.tech/db?sslmode=require"


@pytest.mark.parametrize(
    ("given", "expected"),
    [
        (f"postgres://{NEON}", f"postgresql+psycopg://{NEON}"),
        ("postgresql://u:p@host/db", "postgresql+psycopg://u:p@host/db"),
        ("postgresql+psycopg://u:p@host/db", "postgresql+psycopg://u:p@host/db"),
    ],
)
def test_plain_postgres_urls_use_the_psycopg_driver(given, expected):
    assert Settings(_env_file=None, database_url=given).database_url == expected


def test_serverless_leaves_pooling_to_neon():
    options = engine_options(settings(serverless=True))

    assert options["poolclass"] is NullPool
    assert options["connect_args"] == {"prepare_threshold": None}


def test_local_keeps_a_connection_pool():
    assert engine_options(settings()) == {"pool_pre_ping": True}
