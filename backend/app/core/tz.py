"""Timezone strategy: timestamps are stored in UTC. 'Today' for a user is computed in THEIR timezone
(UserPreferences.timezone, default from DEFAULT_TIMEZONE), never the server's."""
from datetime import date
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError, available_timezones

from app.core import clock
from app.core.config import get_settings


def valid_timezone(name: str) -> bool:
    return name in available_timezones()


def user_zone(user) -> ZoneInfo:
    name = user.preferences.timezone if user.preferences and user.preferences.timezone else get_settings().default_timezone
    try:
        return ZoneInfo(name)
    except ZoneInfoNotFoundError:
        return ZoneInfo("UTC")


def user_today(user) -> date:
    return clock.now().astimezone(user_zone(user)).date()


def today_in_timezone(name: str | None) -> date | None:
    """Today in a client-supplied IANA timezone (e.g. the phone's), or None if absent/invalid.
    The phone's local date is what the user sees, so at midnight it can be a day ahead of the
    date computed from the stored preference timezone."""
    if not name or not valid_timezone(name):
        return None
    return clock.now().astimezone(ZoneInfo(name)).date()
