import re
from datetime import timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.main import create_app
from app.models import LoginFailure, User, UserSession
from app.services import auth

PASSWORD = "correct horse battery"
PUBLIC_ROUTES = {
    ("GET", "/api/health"),
    ("POST", "/api/auth/login"),
    ("POST", "/api/auth/logout"),
    ("POST", "/api/auth/demo"),
}
SAMPLE_PATH_VALUES = {"due_date": "2026-11-30", "week_start": "2026-11-29"}


@pytest.fixture
def alex(db_session) -> User:
    return auth.create_user(db_session, "Alex@Example.com", "Alex", PASSWORD)


def sign_in(client, email="alex@example.com", password=PASSWORD):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def private_routes() -> list[tuple[str, str]]:
    routes = []
    for template, operations in create_app().openapi()["paths"].items():
        path = re.sub(r"\{(\w+)\}", lambda m: SAMPLE_PATH_VALUES.get(m.group(1), "1"), template)
        routes += [
            (method.upper(), path) for method in operations if (method.upper(), template) not in PUBLIC_ROUTES
        ]
    return sorted(routes)


def test_there_are_private_routes_to_check():
    assert len(private_routes()) > 15


@pytest.mark.parametrize(("method", "path"), private_routes())
def test_every_private_route_requires_sign_in(public_client, method, path):
    response = public_client.request(method, path)

    assert response.status_code == 401, response.text
    assert response.json() == {"detail": "Sign in to continue"}


def test_health_stays_public(public_client):
    assert public_client.get("/api/health").status_code == 200


def test_sign_in_sets_a_locked_down_cookie_and_unlocks_the_api(public_client, db_session, alex):
    response = sign_in(public_client)

    assert response.status_code == 200
    assert response.json() == {"id": alex.id, "email": "alex@example.com", "name": "Alex"}
    cookie = response.headers["set-cookie"]
    for attribute in ("HttpOnly", "SameSite=lax", "Path=/api", "Max-Age=2592000"):
        assert attribute in cookie
    assert public_client.get("/api/auth/me").json()["name"] == "Alex"
    assert public_client.get("/api/bills").status_code == 200

    token = public_client.cookies["session"]
    stored = db_session.scalars(select(UserSession.token_hash)).all()
    assert token not in stored
    assert len(stored) == 1


def test_email_is_matched_ignoring_case_and_spaces(public_client, alex):
    assert sign_in(public_client, email="  ALEX@example.COM ").status_code == 200


@pytest.mark.parametrize(
    ("email", "password"), [("alex@example.com", "wrong password!"), ("nobody@example.com", PASSWORD)]
)
def test_wrong_password_and_unknown_email_look_the_same(public_client, alex, email, password):
    response = sign_in(public_client, email, password)

    assert response.status_code == 401
    assert response.json() == {"detail": "Email or password is incorrect."}
    assert "set-cookie" not in response.headers


def test_five_failures_lock_the_email_for_fifteen_minutes(public_client, alex, db_session):
    auth.create_user(db_session, "sam@example.com", "Sam", PASSWORD)
    for _ in range(5):
        assert sign_in(public_client, password="wrong password!").status_code == 401

    locked = sign_in(public_client)

    assert locked.status_code == 429
    assert locked.json() == {"detail": "Too many failed sign-ins. Try again in 15 minutes."}
    assert locked.headers["retry-after"] == "900"
    assert sign_in(public_client, email="sam@example.com").status_code == 200


def test_unknown_emails_are_locked_too(public_client):
    for _ in range(5):
        sign_in(public_client, email="guess@example.com")

    assert sign_in(public_client, email="guess@example.com").status_code == 429


def test_a_successful_sign_in_resets_the_failure_count(public_client, alex):
    for _ in range(4):
        sign_in(public_client, password="wrong password!")
    assert sign_in(public_client).status_code == 200
    for _ in range(4):
        sign_in(public_client, password="wrong password!")

    assert sign_in(public_client).status_code == 200


def test_lockout_ends_after_fifteen_minutes(db_session, alex):
    start = auth.utc_now()
    for minute in range(5):
        with pytest.raises(auth.InvalidCredentials):
            auth.authenticate(db_session, "alex@example.com", "nope", start + timedelta(minutes=minute))

    with pytest.raises(auth.TooManyAttempts) as locked:
        auth.authenticate(db_session, "alex@example.com", PASSWORD, start + timedelta(minutes=5))
    assert locked.value.retry_after == timedelta(minutes=10)

    later = start + timedelta(minutes=15, seconds=1)
    assert auth.authenticate(db_session, "alex@example.com", PASSWORD, later) == alex


def test_deactivated_accounts_cannot_sign_in_and_lose_existing_sessions(public_client, db_session, alex):
    assert sign_in(public_client).status_code == 200
    alex.is_active = False
    db_session.commit()

    assert public_client.get("/api/auth/me").status_code == 401
    assert sign_in(public_client).status_code == 401


def test_sessions_expire(db_session, alex):
    now = auth.utc_now()
    token = auth.start_session(db_session, alex, now, days=30)

    assert auth.user_for_token(db_session, token, now + timedelta(days=29)) == alex
    assert auth.user_for_token(db_session, token, now + timedelta(days=30)) is None


def test_starting_a_session_clears_out_expired_ones(db_session, alex):
    now = auth.utc_now()
    auth.start_session(db_session, alex, now - timedelta(days=31), days=30)

    auth.start_session(db_session, alex, now, days=30)

    assert len(db_session.scalars(select(UserSession)).all()) == 1


def test_sign_out_ends_the_session_and_clears_the_cookie(public_client, db_session, alex):
    sign_in(public_client)
    token = public_client.cookies["session"]

    response = public_client.post("/api/auth/logout")

    assert response.status_code == 204
    assert 'session=""' in response.headers["set-cookie"]
    assert auth.user_for_token(db_session, token, auth.utc_now()) is None
    public_client.cookies.set("session", token, path="/api")
    assert public_client.get("/api/auth/me").status_code == 401


def test_sign_out_when_signed_out_is_fine(public_client):
    assert public_client.post("/api/auth/logout").status_code == 204


def test_a_made_up_token_is_rejected(public_client, alex):
    public_client.cookies.set("session", "not-a-real-token", path="/api")

    assert public_client.get("/api/auth/me").status_code == 401


def test_changing_password_signs_out_other_browsers_only(public_client, db_session, alex):
    other_browser = auth.start_session(db_session, alex, auth.utc_now(), days=30)
    sign_in(public_client)

    response = public_client.put(
        "/api/auth/password", json={"current_password": PASSWORD, "new_password": "a brand new passphrase"}
    )

    assert response.status_code == 204
    assert public_client.get("/api/auth/me").status_code == 200
    assert auth.user_for_token(db_session, other_browser, auth.utc_now()) is None
    public_client.post("/api/auth/logout")
    assert sign_in(public_client).status_code == 401
    assert sign_in(public_client, password="a brand new passphrase").status_code == 200


@pytest.mark.parametrize(
    ("current", "new", "message"),
    [
        ("wrong password!", "a brand new passphrase", "Current password is incorrect."),
        (PASSWORD, "too short", "New password: Use at least 12 characters."),
        (PASSWORD, "x" * 129, "New password: Use at most 128 characters."),
    ],
)
def test_password_change_rules(public_client, alex, current, new, message):
    sign_in(public_client)

    body = {"current_password": current, "new_password": new}
    response = public_client.put("/api/auth/password", json=body)

    assert response.status_code == 422
    assert response.json() == {"detail": message}


def test_failed_sign_ins_are_not_kept_forever(db_session, alex):
    now = auth.utc_now()
    db_session.add(LoginFailure(email="old@example.com", failed_at=now - timedelta(hours=1)))
    db_session.commit()

    auth.start_session(db_session, alex, now, days=30)

    assert db_session.scalars(select(LoginFailure)).all() == []


def test_create_user_rejects_duplicates_and_short_passwords(db_session, alex):
    with pytest.raises(auth.UserExists):
        auth.create_user(db_session, "ALEX@example.com", "Alex again", PASSWORD)
    with pytest.raises(auth.WeakPassword):
        auth.create_user(db_session, "sam@example.com", "Sam", "short")


def test_set_password_signs_the_user_out_everywhere(db_session, alex):
    token = auth.start_session(db_session, alex, auth.utc_now(), days=30)

    auth.set_password(db_session, "alex@example.com", "reset by the admin")

    assert auth.user_for_token(db_session, token, auth.utc_now()) is None
    assert auth.authenticate(db_session, "alex@example.com", "reset by the admin", auth.utc_now()) == alex
    with pytest.raises(auth.UserNotFound):
        auth.set_password(db_session, "nobody@example.com", "reset by the admin")


def test_passwords_are_stored_as_argon2id_hashes(alex):
    assert alex.password_hash.startswith("$argon2id$")
    assert PASSWORD not in alex.password_hash


@pytest.mark.parametrize("email", ["Mixed@Example.com", " padded@example.com", "no-at-sign"])
def test_database_rejects_unnormalized_emails(db_session, email):
    db_session.add(User(email=email, name="X", password_hash="x"))

    with pytest.raises(IntegrityError, match="ck_users_email_normalized"):
        db_session.flush()
