from datetime import date

from app.modules.cycle_tracking.engine import Period, summarise


def P(a, b=None):
    return Period(date.fromisoformat(a), date.fromisoformat(b) if b else None)


def test_no_data_makes_no_prediction():
    r = summarise([], date(2026, 1, 1))
    assert r["next_period_estimate"] is None and r["phase"] == "unknown"


def test_average_and_prediction():
    ps = [P("2026-01-01", "2026-01-05"), P("2026-01-29", "2026-02-02"), P("2026-02-26", "2026-03-02")]
    r = summarise(ps, date(2026, 3, 10))
    assert r["cycle_lengths"] == [28, 28]
    assert r["average_cycle_length"] == 28.0
    assert r["next_period_estimate"] == "2026-03-26"
    assert r["average_period_duration"] == 5.0
    assert r["is_estimate"] is True


def test_single_period_without_typical_has_no_estimate():
    r = summarise([P("2026-01-01", "2026-01-05")], date(2026, 1, 3))
    assert r["next_period_estimate"] is None and r["phase"] == "menstrual"


def test_typical_length_fallback_is_labelled():
    r = summarise([P("2026-01-01", "2026-01-05")], date(2026, 1, 10), typical_cycle=30)
    assert r["prediction_basis"] == "self_reported_typical" and r["next_period_estimate"] == "2026-01-31"


def test_gaps_from_unlogged_cycles_are_ignored():
    r = summarise([P("2026-01-01"), P("2026-05-01")], date(2026, 5, 2))
    assert r["average_cycle_length"] is None


def test_phases():
    ps = [P("2026-01-01", "2026-01-05"), P("2026-01-29", "2026-02-02")]
    assert summarise(ps, date(2026, 2, 5))["phase"] == "follicular"
    assert summarise(ps, date(2026, 2, 11))["phase"] == "ovulatory"
    assert summarise(ps, date(2026, 2, 22))["phase"] == "luteal"
