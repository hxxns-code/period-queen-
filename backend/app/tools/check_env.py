"""Validates backend/.env before starting: required keys, key formats, database reachability. Never prints secret values."""
import sys

from cryptography.fernet import Fernet
from sqlalchemy import text

from app.core.config import Settings


def main() -> int:
    problems = []
    try:
        s = Settings()
    except Exception as e:  # noqa: BLE001
        print(f"could not read settings: {type(e).__name__}"); return 1
    if len(s.secret_key) < 32:
        problems.append("SECRET_KEY is missing or shorter than 32 characters")
    for name, val in (("NOTES_ENCRYPTION_KEY", s.notes_encryption_key), ("BACKUP_KEY", s.backup_key)):
        if not val:
            (problems if (name == "NOTES_ENCRYPTION_KEY" and s.is_production) else []).append(f"{name} is not set")
            print(f"note: {name} is not set" + (" (notes/symptoms will be stored unencrypted)" if name == "NOTES_ENCRYPTION_KEY" else " (encrypted backups unavailable)"))
        else:
            try: Fernet(val.encode())
            except Exception: problems.append(f"{name} is not a valid Fernet key")
    if s.is_production and "localhost" in s.cors_origins:
        problems.append("CORS_ORIGINS still points at localhost in production")
    if s.ai_provider:
        from app.modules.ai_companion.providers import configuration_problem
        if (p := configuration_problem(s)):
            problems.append(f"AI companion: {p}")
    if any((s.vapid_private_key, s.vapid_public_key, s.vapid_subject)) and not (s.vapid_private_key and s.vapid_public_key and s.vapid_subject):
        problems.append("push notifications: VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY and VAPID_SUBJECT must all be set")
    if not s.vapid_private_key:
        print("note: VAPID keys not set (server push disabled; reminders only appear while the app is open)")
    if not s.ai_provider:
        print("note: AI_PROVIDER not set (companion disabled)")
    if "CHANGE_ME" in s.database_url:
        problems.append("DATABASE_URL still contains the CHANGE_ME placeholder")
    if not problems:
        try:
            from app.database.session import get_engine
            with get_engine().connect() as c:
                c.execute(text("select 1"))
        except Exception as e:  # noqa: BLE001
            problems.append(f"cannot connect to the database ({type(e).__name__}). is PostgreSQL running and DATABASE_URL correct?")
    for p in problems:
        print("PROBLEM:", p)
    print("environment OK" if not problems else "fix the problems above, then try again")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
