"""Operator commands:
  python -m app.cli create-user EMAIL ["Display Name"]   (only if no user exists)
  python -m app.cli create-admin EMAIL ["Display Name"]  (extra account; EMAIL must match ADMIN_EMAIL)
  python -m app.cli reset-password EMAIL                 (revokes all sessions; this is the password-recovery path)
  python -m app.cli clear-throttle                       (lift login throttling)
  python -m app.cli purge                                (delete expired sessions and old login attempts)"""
import getpass
import sys

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.database.session import get_engine
from app.models import HealthProfile, LoginAttempt, User, UserPreferences, UserProfile
from app.modules.authentication import service as svc


def create_user(db: Session, email: str, password: str, name: str | None, *, allow_additional: bool = False) -> User:
    if db.scalar(select(User.id).limit(1)) and not allow_additional:
        raise SystemExit("a user already exists; this app is single-user")
    if db.scalar(select(User.id).where(User.email == email.lower())):
        raise SystemExit("that email already has an account")
    if len(password) < 12:
        raise SystemExit("password must be at least 12 characters")
    u = User(email=email.lower(), password_hash=hash_password(password),
             profile=UserProfile(display_name=name), preferences=UserPreferences())
    db.add(u); db.commit()
    return u


def create_admin_user(db: Session, email: str, password: str, name: str | None) -> User:
    """Create Hassan's admin account (the only account allowed to manage personal notes)."""
    from app.core.config import get_settings
    admin = get_settings().admin_email.strip().lower()
    if not admin or email.strip().lower() != admin:
        raise SystemExit("ADMIN_EMAIL is not set to this address; refusing to create an admin account")
    return create_user(db, email, password, name, allow_additional=True)


def reset_password(db: Session, email: str, password: str) -> None:
    u = db.scalar(select(User).where(User.email == email.lower()))
    if not u:
        raise SystemExit("no such user")
    if len(password) < 12:
        raise SystemExit("password must be at least 12 characters")
    u.password_hash = hash_password(password); db.commit()
    svc.revoke_all(db, u.id)


def _ask_password() -> str:
    pw = getpass.getpass("password (min 12 chars): ")
    if pw != getpass.getpass("repeat: "):
        raise SystemExit("passwords differ")
    return pw


def main() -> None:
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    with Session(get_engine()) as db:
        if cmd == "create-user" and len(sys.argv) >= 3:
            create_user(db, sys.argv[2], _ask_password(), sys.argv[3] if len(sys.argv) > 3 else None); print("account created")
        elif cmd == "create-admin" and len(sys.argv) >= 3:
            create_admin_user(db, sys.argv[2], _ask_password(), sys.argv[3] if len(sys.argv) > 3 else "Hassan"); print("admin account created")
        elif cmd == "reset-password" and len(sys.argv) >= 3:
            reset_password(db, sys.argv[2], _ask_password()); print("password reset; all sessions revoked")
        elif cmd == "clear-throttle":
            db.execute(delete(LoginAttempt)); db.commit(); print("throttling cleared")
        elif cmd == "purge":
            svc.purge_sessions(db); svc.purge_attempts(db); db.commit(); print("purged")
        else:
            raise SystemExit(__doc__)


if __name__ == "__main__":
    main()
