from datetime import date

from app.modules.cycle_tracking.engine import Period, phase_on_day, summarise


def P(a, b=None):
    return Period(date.fromisoformat(a), date.fromisoformat(b) if b else None)


REGULAR = [P("2026-01-01", "2026-01-05"), P("2026-01-29", "2026-02-02"), P("2026-02-26", "2026-03-02"), P("2026-03-26", "2026-03-30")]


def test_no_data_no_prediction():
    r = summarise([], date(2026, 1, 1))
    assert r["next_period"] is None and r["phase"] == "unknown" and r["status"] == "no_data"


def test_prediction_is_a_range_with_confidence():
    r = summarise(REGULAR, date(2026, 4, 5))
    n = r["next_period"]
    assert n["expected"] == "2026-04-23" and n["earliest"] < n["expected"] < n["latest"]
    assert n["confidence"] == "medium"  # 3 cycles, std 0
    assert r["average_cycle_length"] == 28.0 and r["average_period_duration"] == 5.0


def test_ovulation_is_labelled_rough_estimate_range():
    o = summarise(REGULAR, date(2026, 4, 5))["ovulation_estimate"]
    assert o["earliest"] < o["latest"] and "isn't for contraception" in o["note"] and "can't tell you when you ovulate" in o["note"]


def test_single_period_no_estimate_without_typical():
    r = summarise([P("2026-01-01", "2026-01-05")], date(2026, 1, 3))
    assert r["next_period"] is None and r["phase"] == "menstrual" and r["status"] == "period_in_progress"


def test_typical_length_fallback_is_low_confidence_and_labelled():
    r = summarise([P("2026-01-01", "2026-01-05")], date(2026, 1, 10), typical_cycle=30)
    assert r["next_period"]["basis"] == "self_reported" and r["next_period"]["confidence"] == "low"


def test_open_period_not_assumed_ten_days():
    ps = [P("2026-01-01", "2026-01-05"), P("2026-01-29")]
    assert summarise(ps, date(2026, 2, 3))["status"] == "period_in_progress"
    old = summarise(ps, date(2026, 2, 20))  # 23 days later, no end logged
    assert old["status"] == "period_end_not_logged" and old["phase"] == "unknown"
    assert phase_on_day(date(2026, 2, 8), ps, 28.0) is None  # historical open period: only first 3 days assumed


def test_irregular_cycles_are_flagged_and_widen_range():
    ps = [P("2026-01-01", "2026-01-05"), P("2026-01-21", "2026-01-25"), P("2026-03-01", "2026-03-05"), P("2026-03-30", "2026-04-03")]
    r = summarise(ps, date(2026, 4, 10))
    assert r["consistency"] == "wide variation" and r["next_period"]["confidence"] == "low"
    assert any("vary widely" in n for n in r["notes"])


def test_gaps_ignored():
    assert summarise([P("2026-01-01"), P("2026-05-01")], date(2026, 5, 2))["average_cycle_length"] is None


def test_late_period_note_mentions_pregnancy_possibility():
    r = summarise(REGULAR, date(2026, 5, 20))
    assert any("pregnancy" in n for n in r["notes"]) and r["status"] == "late_or_unclear" and r["phase"] == "unknown"


def test_phases_on_regular_cycle():
    assert phase_on_day(date(2026, 3, 28), REGULAR, 28.0) == "menstrual"
    assert phase_on_day(date(2026, 4, 5), REGULAR, 28.0) == "follicular"
    assert phase_on_day(date(2026, 4, 9), REGULAR, 28.0) == "ovulatory"  # cycle day 15 ~ 14 +/- 2... within heuristic window
    assert phase_on_day(date(2026, 4, 18), REGULAR, 28.0) == "luteal"
