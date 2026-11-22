"""Builds the ONLY personal context ever sent to an AI provider, and only if the user switched sharing on.
Included: cycle day, estimated phase, average logged cycle length, estimated next-period range. NOT included: name, email, notes,
symptoms, check-in values, health answers, medications, routines, anything free-text, or conversation history from other chats."""
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.tz import user_today
from app.models import PeriodEntry, User
from app.modules.cycle_tracking.engine import Period, summarise


def cycle_context(db: Session, user: User, today: date | None = None) -> str:
    rows = db.scalars(select(PeriodEntry).where(PeriodEntry.user_id == user.id)).all()
    p = user.profile
    s = summarise([Period(r.start_date, r.end_date) for r in rows], today or user_today(user),
                  p.typical_cycle_length if p else None, p.typical_period_length if p else None)
    if not s["cycle_day"]:
        return "cycle context (shared by the user): no cycle data logged yet."
    parts = [f"cycle day {s['cycle_day']}", f"estimated phase: {s['phase']} (an estimate)"]
    if s["average_cycle_length"]:
        parts.append(f"average logged cycle length about {s['average_cycle_length']} days")
    n = s["next_period"]
    if n:
        parts.append(f"next period estimated between {n['earliest']} and {n['latest']} ({n['confidence']} confidence)")
    return "cycle context (shared by the user, all values are estimates from her own logs): " + "; ".join(parts) + "."
