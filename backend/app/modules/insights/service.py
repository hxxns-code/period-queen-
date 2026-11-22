"""Insights computed ONLY from logged data. Phase patterns need enough data and are associations, not causes."""
from collections import Counter, defaultdict
from datetime import date, timedelta
from statistics import mean

from app.modules.cycle_tracking.engine import Period, cycle_lengths, phase_on_day

METRICS = ("mood", "energy", "pain", "skin", "sleep_hours", "hydration_glasses")
MIN_CYCLES = 3        # logged cycle lengths needed before any phase pattern is shown
MIN_PER_PHASE = 4     # days with a value in a phase before its average is shown


def build(periods: list[Period], checkins: list[dict], today: date, days: int = 90) -> dict:
    ps = sorted(periods, key=lambda p: p.start)
    lens = cycle_lengths(ps)
    avg = round(sum(c["days"] for c in lens) / len(lens), 1) if lens else None
    since = today - timedelta(days=days)
    recent = sorted((c for c in checkins if c["day"] >= since), key=lambda c: c["day"])

    sym = Counter(s for c in recent for s in c["symptoms"])
    out = {
        "window_days": days,
        "cycle_lengths": lens,
        "period_durations": [{"start": p.start.isoformat(), "days": (p.end - p.start).days + 1} for p in ps if p.end],
        "series": [{"day": c["day"].isoformat(), **{m: c[m] for m in METRICS}} for c in recent],
        "checkin_days": len(recent),
        "symptoms": [{"name": n, "days": k} for n, k in sym.most_common(8)],
        "phase_patterns": {"available": False, "reason": ""},
    }
    if len(lens) < MIN_CYCLES:
        out["phase_patterns"]["reason"] = f"needs at least {MIN_CYCLES} logged cycles (you have {len(lens)})."
        return out
    by_phase: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    for c in checkins:
        ph = phase_on_day(c["day"], ps, avg)
        if ph:
            for m in METRICS:
                if c[m] is not None:
                    by_phase[ph][m].append(c[m])
    table = {ph: {m: {"mean": round(mean(v), 1), "n": len(v)} for m, v in ms.items() if len(v) >= MIN_PER_PHASE}
             for ph, ms in by_phase.items()}
    table = {ph: ms for ph, ms in table.items() if ms}
    out["phase_patterns"] = {
        "available": bool(table), "by_phase": table,
        "reason": "" if table else f"needs at least {MIN_PER_PHASE} check-in days with a value in a phase.",
        "caveat": "these are averages of what you logged in each estimated phase. phases are estimates, and a difference doesn't show that your cycle caused it.",
    }
    return out
