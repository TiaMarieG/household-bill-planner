import argparse
import getpass
import sys

from sqlalchemy import delete, select

from app.db import SessionLocal
from app.models import User, UserSession
from app.services import auth


def _prompt_secret(prompt: str) -> str:
    """Read a password without showing it; where typing can't be hidden (Git Bash), read it visibly."""
    if sys.stdin.isatty():
        return getpass.getpass(prompt)
    print("(This terminal can't hide typing; the password will be visible.)", file=sys.stderr)
    return input(prompt)


def _ask_password() -> str:
    """Prompt twice, so a typo can't lock you out; the password never goes into shell history."""
    while True:
        password = _prompt_secret("New password (12+ characters): ")
        try:
            auth.check_password_rules(password)
        except auth.WeakPassword as error:
            print(error, file=sys.stderr)
            continue
        if _prompt_secret("Type it again: ") == password:
            return password
        print("Those didn't match; try again.", file=sys.stderr)


def main(argv: list[str] | None = None) -> int:
    """Command-line entry point for managing sign-in accounts: python -m app.users <command>."""
    parser = argparse.ArgumentParser(prog="npm run user --", description="Manage who can sign in.")
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("create", help="add an account")
    create.add_argument("email")
    create.add_argument("name", help="shown in the app, e.g. Alex")
    commands.add_parser("list", help="show every account")
    for name, text in [
        ("set-password", "replace a forgotten password and sign out everywhere"),
        ("deactivate", "block sign-in and sign out everywhere"),
        ("activate", "allow sign-in again"),
    ]:
        commands.add_parser(name, help=text).add_argument("email")
    args = parser.parse_args(argv)

    with SessionLocal() as session:
        if args.command == "list":
            for user in session.scalars(select(User).order_by(User.email)):
                print(f"{user.email}  {user.name}{'' if user.is_active else '  (deactivated)'}")
            return 0

        if args.command == "create":
            try:
                auth.create_user(session, args.email, args.name, _ask_password())
            except auth.UserExists:
                print(f"{args.email} already has an account.", file=sys.stderr)
                return 1
            print(f"Created {auth.normalize_email(args.email)}.")
            return 0

        if args.command == "set-password":
            try:
                auth.set_password(session, args.email, _ask_password())
            except auth.UserNotFound:
                print(f"No account for {args.email}.", file=sys.stderr)
                return 1
            print("Password changed; every browser was signed out.")
            return 0

        user = session.scalar(select(User).where(User.email == auth.normalize_email(args.email)))
        if user is None:
            print(f"No account for {args.email}.", file=sys.stderr)
            return 1
        user.is_active = args.command == "activate"
        if not user.is_active:
            session.execute(delete(UserSession).where(UserSession.user_id == user.id))
        session.commit()
        print(f"{user.email} {'can sign in again' if user.is_active else 'is deactivated'}.")
        return 0


if __name__ == "__main__":
    sys.exit(main())
