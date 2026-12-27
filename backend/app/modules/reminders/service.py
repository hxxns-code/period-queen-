"""When is a reminder due? Pure functions plus a dispatcher that takes an injectable sender (so delivery is testable).

Time: reminders store a wall-clock time and are evaluated in the user's timezone, so 09:00 stays 09:00 across daylight-saving changes.
A reminder fires at most once per 'key' (a local date, or an estimated period start), on the day it is due, once its time has passed.
If the worker was down, it still fires later the same local day; it never fires for a day that has already ended.
Period reminders use the same ESTIMATES as the Cycle screen and say so."""
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from typing import Callable
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import clock
from app.core.tz import user_zone
from app.models import DailyCheckIn, PeriodEntry, PushSubscription, Reminder, User
from app.modules.cycle_tracking.engine import Period, summarise

GENERIC_TITLE, GENERIC_BODY = "period queen", "a gentle reminder is waiting for you."


@dataclass
class Due:
    key: str
    title: str
    body: str


@dataclass
class Ctx:
    zone: ZoneInfo
    now: datetime
    today: date
    summary: dict
    checked_in_today: bool


def _hm(t: str) -> time:
    h, m = t.split(":")
    return time(int(h), int(m))


def at_local(day: date, t: str, zone: ZoneInfo) -> datetime:
    """The UTC instant of wall-clock `t` on local `day`. Times that don't exist (spring forward) land just after the gap."""
    return datetime.combine(day, _hm(t), tzinfo=zone).astimezone(timezone.utc)


def build_ctx(db: Session, user: User, now: datetime) -> Ctx:
    zone = user_zone(user)
    today = now.astimezone(zone).date()
    rows = db.scalars(select(PeriodEntry).where(PeriodEntry.user_id == user.id)).all()
    p = user.profile
    summary = summarise([Period(r.start_date, r.end_date) for r in rows], today, p.typical_cycle_length if p else None, p.typical_period_length if p else None)
    c = db.scalar(select(DailyCheckIn).where(DailyCheckIn.user_id == user.id, DailyCheckIn.day == today))
    answered = bool(c and any(getattr(c, f) is not None for f in ("mood", "energy", "pain", "skin", "sleep_hours", "hydration_glasses", "symptoms")))
    return Ctx(zone, now, today, summary, answered)


def _day(d: str) -> str:
    x = date.fromisoformat(d)
    return f"{x.day} {x.strftime('%b')}"


def due(r: Reminder, ctx: Ctx) -> Due | None:
    if not r.enabled:
        return None
    if r.kind == "daily_checkin" or (r.kind == "custom" and r.recurrence in ("daily", "weekly", "once")):
        if r.kind == "custom":
            if r.recurrence == "once" and r.once_date != ctx.today:
                return None
            if r.recurrence == "weekly" and ctx.today.weekday() not in {int(x) for x in (r.weekdays or "").split(",") if x != ""}:
                return None
        key, target_day = ctx.today.isoformat(), ctx.today
        if r.last_key == key or ctx.now < at_local(target_day, r.time_local, ctx.zone):
            return None
        if r.kind == "daily_checkin":
            if ctx.checked_in_today:
                return None  # already done today: don't nag
            return Due(key, "make sure to log in for today", "log your check-in for today before bed. a few taps, and you can skip anything.")
        return Due(key, r.title or "reminder", r.body or "")
    n = ctx.summary.get("next_period")
    if r.kind == "prediction_updated":
        # Event-like: fires whenever the estimate changes (worker polls, so within ~30s).
        if not n:
            return None
        key = f"P:{n['expected']}|{n['earliest']}|{n['latest']}|{n['confidence']}"
        if r.last_key == key:
            return None
        return Due(key, "your period estimate changed", f"your next period is now estimated around {_day(n['expected'])}. it's an estimate, not a certainty.")
    if not n or r.kind not in ("period_upcoming", "period_check"):
        return None
    expected = date.fromisoformat(n["expected"])
    key = f"E:{n['expected']}"
    if r.last_key == key:
        return None
    if r.kind == "period_upcoming":
        target_day = expected - timedelta(days=r.offset_days)
        if ctx.summary.get("status") == "period_in_progress" or ctx.today != target_day or ctx.now < at_local(target_day, r.time_local, ctx.zone):
            return None
        if ctx.summary.get("trend") == "earlier":
            body = f"your recent cycles have been shorter, so it may come earlier than {_day(n['expected'])}. it's an estimate, not a certainty."
        else:
            body = f"estimated around {_day(n['earliest'])} to {_day(n['latest'])}. it's an estimate, not a certainty."
        return Due(key, "your period may be coming", body)
    target_day = expected + timedelta(days=r.offset_days)
    last_start = ctx.summary.get("last_period_start")
    if (last_start and date.fromisoformat(last_start) >= expected - timedelta(days=10)) or ctx.today != target_day or ctx.now < at_local(target_day, r.time_local, ctx.zone):
        return None
    return Due(key, "did your period start?", "your estimated date has passed. if it started, log it so your estimates stay useful. a late period can have many causes.")


def next_occurrence(r: Reminder, ctx: Ctx) -> str | None:
    """Local wall-clock date-time of the next planned delivery (for display only), or None."""
    if not r.enabled:
        return None
    if r.kind in ("period_upcoming", "period_check"):
        n = ctx.summary.get("next_period")
        if not n or r.last_key == f"E:{n['expected']}":
            return None
        e = date.fromisoformat(n["expected"])
        d = e - timedelta(days=r.offset_days) if r.kind == "period_upcoming" else e + timedelta(days=r.offset_days)
        return datetime.combine(d, _hm(r.time_local)).isoformat(timespec="minutes") if d >= ctx.today else None
    once = r.kind == "custom" and r.recurrence == "once"
    for i in range(1 if once else 15):
        d = r.once_date if once else ctx.today + timedelta(days=i)
        if d is None or d < ctx.today:
            return None
        if r.kind == "custom" and r.recurrence == "weekly" and d.weekday() not in {int(x) for x in (r.weekdays or "").split(",") if x != ""}:
            continue
        if d == ctx.today and (ctx.now >= at_local(d, r.time_local, ctx.zone) or r.last_key == d.isoformat()):
            continue  # today's time has passed (fired or missed)
        return datetime.combine(d, _hm(r.time_local)).isoformat(timespec="minutes")
    return None


def payload_for(d: Due, r: Reminder, user: User) -> dict:
    detailed = user.preferences.notification_detail == "detailed"
    return {"title": d.title if detailed else GENERIC_TITLE, "body": d.body if detailed else GENERIC_BODY, "tag": f"pq-{r.id}", "url": "/"}


Sender = Callable[[PushSubscription, dict], str]  # returns "ok" | "gone" | "error"


def dispatch_due(db: Session, send: Sender, now: datetime | None = None) -> dict:
    now = now or clock.now()
    stats = {"checked": 0, "sent": 0, "no_subscription": 0, "failed": 0, "removed": 0}
    for user in db.scalars(select(User).where(User.is_active.is_(True))):
        reminders = db.scalars(select(Reminder).where(Reminder.user_id == user.id, Reminder.enabled.is_(True))).all()
        if not reminders:
            continue
        ctx = build_ctx(db, user, now)
        subs = db.scalars(select(PushSubscription).where(PushSubscription.user_id == user.id)).all()
        for r in reminders:
            stats["checked"] += 1
            d = due(r, ctx)
            if not d:
                continue
            if not subs:
                stats["no_subscription"] += 1
                continue  # nothing to push to; the open-app (local) path can still deliver it
            delivered = False
            for s in list(subs):
                res = send(s, payload_for(d, r, user))
                if res == "ok":
                    delivered = True; s.last_success_at = now; s.failure_count = 0
                elif res == "gone":
                    db.delete(s); subs.remove(s); stats["removed"] += 1
                else:
                    s.failure_count += 1
                    if s.failure_count >= 10:
                        db.delete(s); subs.remove(s); stats["removed"] += 1
            if delivered:
                mark_fired(r, d.key, now)
                stats["sent"] += 1
            else:
                stats["failed"] += 1
        db.commit()
    return stats


def mark_fired(r: Reminder, key: str, now: datetime) -> None:
    r.last_key, r.last_sent_at = key, now
    if r.kind == "custom" and r.recurrence == "once":
        r.enabled = False
