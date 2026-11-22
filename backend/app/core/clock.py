"""Single source of 'now' so tests can control time. All stored timestamps are timezone-aware UTC."""
from datetime import datetime, timezone

_override = None


def now() -> datetime:
    return _override() if _override else datetime.now(timezone.utc)


def set_override(fn) -> None:
    global _override
    _override = fn


def aware(dt: datetime) -> datetime:
    """SQLite returns naive datetimes; treat them as UTC."""
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
