from contextlib import nullcontext

import pytest
from sqlalchemy import select

from app import users
from app.models import User
from app.services import auth


@pytest.fixture
def cli(db_session, monkeypatch):
    """Run the account command against the test session, answering password prompts from a list."""
    answers: list[str] = []
    monkeypatch.setattr(users, "SessionLocal", lambda: nullcontext(db_session))
    monkeypatch.setattr(users, "_prompt_secret", lambda prompt: answers.pop(0))

    def run(*argv, passwords=()):
        answers[:] = list(passwords)
        code = users.main(list(argv))
        assert answers == [], "not every prepared password was asked for"
        return code

    return run


def test_create_asks_twice_and_retries_short_or_mismatched_passwords(cli, db_session, capsys):
    code = cli(
        "create", "Alex@Example.com", "Alex",
        passwords=["short", "a long household password", "a typo'd password!", "a long household password",
                   "a long household password"],
    )

    assert code == 0
    output = capsys.readouterr()
    assert "Use at least 12 characters." in output.err
    assert "Those didn't match" in output.err
    assert "Created alex@example.com." in output.out
    assert auth.authenticate(db_session, "alex@example.com", "a long household password", auth.utc_now())


def test_create_refuses_a_duplicate(cli, capsys):
    cli("create", "alex@example.com", "Alex", passwords=["a long household password"] * 2)

    assert cli("create", "ALEX@example.com", "Alex", passwords=["another long password"] * 2) == 1
    assert "already has an account" in capsys.readouterr().err


def test_list_shows_accounts_and_who_is_deactivated(cli, db_session, capsys):
    auth.create_user(db_session, "alex@example.com", "Alex", "a long household password")
    auth.create_user(db_session, "sam@example.com", "Sam", "a long household password")
    cli("deactivate", "sam@example.com")
    capsys.readouterr()

    assert cli("list") == 0
    assert capsys.readouterr().out.splitlines() == [
        "alex@example.com  Alex",
        "sam@example.com  Sam  (deactivated)",
    ]


def test_deactivate_signs_out_everywhere_and_activate_restores_sign_in(cli, db_session):
    user = auth.create_user(db_session, "sam@example.com", "Sam", "a long household password")
    token = auth.start_session(db_session, user, auth.utc_now(), days=30)

    assert cli("deactivate", "sam@example.com") == 0
    assert auth.user_for_token(db_session, token, auth.utc_now()) is None
    assert cli("activate", "sam@example.com") == 0
    assert db_session.scalar(select(User.is_active).where(User.id == user.id)) is True


def test_set_password_for_a_forgotten_password(cli, db_session):
    auth.create_user(db_session, "sam@example.com", "Sam", "a long household password")

    assert cli("set-password", "sam@example.com", passwords=["a brand new passphrase"] * 2) == 0
    assert auth.authenticate(db_session, "sam@example.com", "a brand new passphrase", auth.utc_now())


@pytest.mark.parametrize("command", ["set-password", "deactivate", "activate"])
def test_unknown_email_is_an_error(cli, capsys, command):
    passwords = ["a brand new passphrase"] * 2 if command == "set-password" else ()

    assert cli(command, "nobody@example.com", passwords=passwords) == 1
    assert "No account for nobody@example.com." in capsys.readouterr().err


def test_hidden_prompt_when_the_terminal_supports_it(monkeypatch):
    monkeypatch.setattr(users.sys.stdin, "isatty", lambda: True, raising=False)
    monkeypatch.setattr(users.getpass, "getpass", lambda prompt: "hidden")

    assert users._prompt_secret("Password: ") == "hidden"


def test_visible_prompt_with_a_warning_where_typing_cant_be_hidden(monkeypatch, capsys):
    monkeypatch.setattr(users.sys.stdin, "isatty", lambda: False, raising=False)
    monkeypatch.setattr("builtins.input", lambda prompt: "typed")

    assert users._prompt_secret("Password: ") == "typed"
    assert "will be visible" in capsys.readouterr().err
