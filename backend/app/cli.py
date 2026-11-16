"""Create the single private account:  python -m app.cli create-user you@example.com "Display Name"
Refuses to run if a user already exists."""
import getpass
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.database.session import get_engine
from app.models import User, UserPreferences, UserProfile


def create_user(db: Session, email: str, password: str, name: str | None) -> User:
    if db.scalar(select(User.id).limit(1)):
        raise SystemExit("a user already exists; this app is single-user")
    if len(password) < 12:
        raise SystemExit("password must be at least 12 characters")
    u = User(email=email.lower(), password_hash=hash_password(password),
             profile=UserProfile(display_name=name), preferences=UserPreferences())
    db.add(u); db.commit()
    return u


def main() -> None:
    if len(sys.argv) < 3 or sys.argv[1] != "create-user":
        raise SystemExit('usage: python -m app.cli create-user EMAIL ["Display Name"]')
    pw = getpass.getpass("password (min 12 chars): ")
    if pw != getpass.getpass("repeat: "):
        raise SystemExit("passwords differ")
    with Session(get_engine()) as db:
        create_user(db, sys.argv[2], pw, sys.argv[3] if len(sys.argv) > 3 else None)
    print("account created")


if __name__ == "__main__":
    main()
