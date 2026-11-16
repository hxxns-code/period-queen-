"""Cycle statistics and ESTIMATES. Pure functions, no DB access.

Limitations (also in docs): predictions use the mean of recorded start-to-start
intervals. With fewer than 2 recorded cycles, or irregular cycles, they are weak.
Ovulation is assumed ~14 days before the next period, which is a population
heuristic and often wrong for individuals. Nothing here is medical advice.
"""
from dataclasses import dataclass
from datetime import date, timedelta
from statistics import mean, pstdev

MIN_PLAUSIBLE = 15
MAX_PLAUSIBLE = 90


@dataclass
class Period:
    start: date
    end: date | None


def cycle_lengths(periods: list[Period]) -> list[int]:
    starts = sorted(p.start for p in periods)
    out = [(b - a).days for a, b in zip(starts, starts[1:])]
    return [d for d in out if MIN_PLAUSIBLE <= d <= MAX_PLAUSIBLE]  # skip gaps from unlogged cycles


def summarise(periods: list[Period], today: date, typical_cycle: int | None = None) -> dict:
    ps = sorted(periods, key=lambda p: p.start)
    lengths = cycle_lengths(ps)
    durations = [(p.end - p.start).days + 1 for p in ps if p.end]
    avg_cycle = round(mean(lengths), 1) if lengths else None
    result = {
        "recorded_periods": len(ps),
        "cycle_lengths": lengths[-12:],
        "average_cycle_length": avg_cycle,
        "cycle_length_std": round(pstdev(lengths), 1) if len(lengths) >= 2 else None,
        "cycle_length_range": [min(lengths), max(lengths)] if lengths else None,
        "average_period_duration": round(mean(durations), 1) if durations else None,
        "last_period_start": None, "cycle_day": None,
        "phase": "unknown", "next_period_estimate": None, "days_until_next_estimate": None,
        "prediction_basis": "none", "is_estimate": True, "notes": [],
    }
    if not ps:
        result["notes"].append("no periods recorded yet")
        return result
    last = ps[-1]
    result["last_period_start"] = last.start.isoformat()
    cycle_day = (today - last.start).days + 1
    result["cycle_day"] = cycle_day if cycle_day >= 1 else None

    basis_len = avg_cycle
    if basis_len is not None:
        result["prediction_basis"] = "recorded_average"
        if len(lengths) < 3:
            result["notes"].append("based on fewer than 3 recorded cycles, so treat this as rough")
        if result["cycle_length_std"] and result["cycle_length_std"] > 4:
            result["notes"].append("your recorded cycles vary quite a bit, so this estimate is less reliable")
    elif typical_cycle:
        basis_len = float(typical_cycle)
        result["prediction_basis"] = "self_reported_typical"
        result["notes"].append("based on the typical length you entered, not on recorded cycles")
    if basis_len is None:
        result["notes"].append("log at least two period start dates to get an estimate")
    else:
        nxt = last.start + timedelta(days=round(basis_len))
        result["next_period_estimate"] = nxt.isoformat()
        result["days_until_next_estimate"] = (nxt - today).days
        if (nxt - today).days < 0:
            result["notes"].append("the estimated date has passed; late periods can have many causes, including pregnancy")

    # Phase (visual theming only)
    if cycle_day < 1:
        return result
    period_len = round(result["average_period_duration"] or 5)
    ongoing = last.end is None and cycle_day <= 10
    in_period = (last.end is not None and today <= last.end) or ongoing or (last.end is None and cycle_day <= period_len)
    if in_period:
        result["phase"] = "menstrual"
    elif basis_len is not None and cycle_day <= basis_len + 7:
        ovulation_day = round(basis_len) - 14
        if cycle_day < ovulation_day - 1:
            result["phase"] = "follicular"
        elif cycle_day <= ovulation_day + 1:
            result["phase"] = "ovulatory"
        else:
            result["phase"] = "luteal"
    return result
