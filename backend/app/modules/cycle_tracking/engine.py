"""Cycle statistics and ESTIMATES. Pure functions, no DB access, no clock: callers pass `today`.

What is LOGGED (dates the user entered) is kept separate from what is ESTIMATED (everything under
`next_period`, `ovulation_estimate`, `phase`). Estimates are ranges with a confidence label, never a single
certain date. Ovulation here is a rough population heuristic (about 14 days before the expected next period);
it cannot confirm ovulation, must not be used for contraception or conception timing, and is often wrong.
"""
import math
from dataclasses import dataclass
from datetime import date, timedelta
from statistics import mean, pstdev

MIN_PLAUSIBLE, MAX_PLAUSIBLE = 15, 90
OPEN_PERIOD_GRACE_DAYS = 14  # an open period older than this is treated as "end not logged", not as still bleeding
APPROACHING_DAYS = 7  # mark "approaching" once the estimated window is within this many days
TREND_TOLERANCE_DAYS = 2  # a cycle must deviate this many days from the average to count as a trend


@dataclass
class Period:
    start: date
    end: date | None


def cycle_lengths(periods: list[Period]) -> list[dict]:
    starts = sorted(p.start for p in periods)
    out = []
    for a, b in zip(starts, starts[1:]):
        d = (b - a).days
        if MIN_PLAUSIBLE <= d <= MAX_PLAUSIBLE:  # gaps from unlogged cycles / very short intervals are skipped
            out.append({"start": a.isoformat(), "days": d})
    return out


def _confidence(n: int, std: float | None) -> str:
    if n >= 6 and std is not None and std <= 2:
        return "high"
    if n >= 3 and std is not None and std <= 4:
        return "medium"
    return "low"


def _consistency(std: float | None) -> str:
    if std is None:
        return "unknown"
    return "consistent" if std <= 2 else "some variation" if std <= 4 else "wide variation"


def cycle_trend(lens: list[dict]) -> str | None:
    """Whether the most recent completed cycle departs from the established pattern (the
    average of the prior cycles). Requires >=3 logged cycles and a >=2-day deviation so a
    single short or long cycle isn't mistaken for a trend. Returns 'earlier'/'later'/'steady',
    or None without enough history."""
    if len(lens) < 3:
        return None
    prior = [c["days"] for c in lens[:-1]]
    prior_avg = sum(prior) / len(prior)
    last = lens[-1]["days"]
    if last <= prior_avg - TREND_TOLERANCE_DAYS:
        return "earlier"
    if last >= prior_avg + TREND_TOLERANCE_DAYS:
        return "later"
    return "steady"


def prediction_status(n: dict | None, today: date, recorded: int) -> str:
    """Classify the expected-period state: no_data | insufficient | upcoming | approaching | expected | passed."""
    if n is None:
        return "no_data" if recorded == 0 else "insufficient"
    earliest = date.fromisoformat(n["earliest"])
    latest = date.fromisoformat(n["latest"])
    if today > latest:
        return "passed"
    if earliest <= today <= latest:
        return "expected"
    if 0 <= (earliest - today).days <= APPROACHING_DAYS:
        return "approaching"
    return "upcoming"


def phase_on_day(day: date, periods: list[Period], avg_len: float | None) -> str | None:
    """Estimated phase on a given day, or None when it can't be estimated honestly."""
    prior = [p for p in periods if p.start <= day]
    if not prior:
        return None
    last = max(prior, key=lambda p: p.start)
    cd = (day - last.start).days + 1
    if last.end is not None:
        if day <= last.end:
            return "menstrual"
    elif cd <= 3:
        return "menstrual"  # open period: only the first days are assumed, no 10-day guess
    else:
        return None
    if avg_len is None or cd > avg_len + 7:
        return None
    ov = round(avg_len) - 13  # next period starts on cycle day L+1; ovulation heuristic = 14 days before that
    return "follicular" if cd < ov - 2 else "ovulatory" if cd <= ov + 2 else "luteal"


def summarise(periods: list[Period], today: date, typical_cycle: int | None = None, typical_period: int | None = None) -> dict:
    ps = sorted(periods, key=lambda p: p.start)
    lens = cycle_lengths(ps)
    days = [c["days"] for c in lens]
    durations = [(p.end - p.start).days + 1 for p in ps if p.end]
    avg = round(mean(days), 1) if days else None
    std = round(pstdev(days), 1) if len(days) >= 2 else None
    res = {
        "recorded_periods": len(ps), "cycle_lengths": lens[-12:], "average_cycle_length": avg, "cycle_length_std": std,
        "cycle_length_range": [min(days), max(days)] if days else None, "consistency": _consistency(std),
        "average_period_duration": round(mean(durations), 1) if durations else None,
        "last_period_start": None, "last_period_end": None, "cycle_day": None, "status": "no_data",
        "phase": "unknown", "next_period": None, "ovulation_estimate": None, "trend": cycle_trend(lens),
        "prediction_status": "no_data", "notes": [], "disclaimer":
        "Everything below 'logged' is an estimate. It is not medical advice and not contraception.",
    }
    if not ps:
        res["notes"].append("no periods logged yet")
        return res
    last = ps[-1]
    res["last_period_start"] = last.start.isoformat()
    res["last_period_end"] = last.end.isoformat() if last.end else None
    cd = (today - last.start).days + 1
    res["cycle_day"] = cd if cd >= 1 else None
    if cd < 1:
        res["notes"].append("the latest logged period starts after today")
        res["prediction_status"] = "insufficient"
        return res

    # --- prediction (range + confidence) ---
    basis_len, basis = (avg, "logged_cycles") if avg else ((float(typical_cycle), "self_reported") if typical_cycle else (None, "none"))
    if basis_len is not None:
        n = len(days)
        half = max(2, math.ceil(std)) if (std is not None and n >= 3) else 4
        expected = last.start + timedelta(days=round(basis_len))
        conf = _confidence(n, std) if basis == "logged_cycles" else "low"
        res["next_period"] = {
            "earliest": (expected - timedelta(days=half)).isoformat(), "expected": expected.isoformat(),
            "latest": (expected + timedelta(days=half)).isoformat(), "confidence": conf, "basis": basis,
            "days_until_expected": (expected - today).days,
        }
        ov = expected - timedelta(days=14)
        res["ovulation_estimate"] = {
            "earliest": (ov - timedelta(days=2)).isoformat(), "latest": (ov + timedelta(days=2)).isoformat(),
            "note": "rough estimate only. it can't tell you when you ovulate and isn't for contraception or conception planning.",
        }
        if basis == "self_reported":
            res["notes"].append("based on the typical length you entered, not on logged cycles")
        elif n < 3:
            res["notes"].append("based on fewer than 3 logged cycles, so the range is wide")
        if std is not None and std > 4:
            res["notes"].append("your logged cycles vary widely, so estimates are less reliable")
        if today > expected + timedelta(days=half):
            res["notes"].append("the estimated window has passed. late periods have many possible causes, including pregnancy; a test or a clinician can help.")
    else:
        res["notes"].append("log at least two period starts to get an estimate")

    # --- status & phase ---
    if last.end is None:
        if cd <= OPEN_PERIOD_GRACE_DAYS:
            res["status"], res["phase"] = "period_in_progress", "menstrual"
        else:
            res["status"], res["phase"] = "period_end_not_logged", "unknown"
            res["notes"].append("this period has no end date. add one so your numbers stay accurate.")
    elif today <= last.end:
        res["status"], res["phase"] = "period_in_progress", "menstrual"
    else:
        ph = phase_on_day(today, ps, basis_len)
        res["phase"] = ph or "unknown"
        res["status"] = "between_periods" if ph else "late_or_unclear"
    res["prediction_status"] = prediction_status(res["next_period"], today, len(ps))
    return res
