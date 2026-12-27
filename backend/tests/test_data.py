from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select, text

from app.core import clock
from app.models import AuthSession, ConsentRecord, DailyCheckIn, PeriodEntry, RoutineItem, User
from tests.conftest import EMAIL, PW, login, new_client

T = date.today()
iso = lambda d: d.isoformat()  # noqa: E731


# ---------- check-ins ----------
def test_partial_checkin_update_keeps_other_fields(authed):
    day = iso(T)
    authed.patch(f"/api/checkins/{day}", json={"mood": 4, "sleep_hours": 7, "hydration_glasses": 6})
    form = authed.get(f"/api/checkins/{day}").json()  # reopening the form loads existing values
    assert (form["mood"], form["sleep_hours"], form["hydration_glasses"]) == (4, 7, 6)
    authed.patch(f"/api/checkins/{day}", json={"energy": 3})
    row = authed.get(f"/api/checkins/{day}").json()
    assert (row["mood"], row["sleep_hours"], row["hydration_glasses"], row["energy"]) == (4, 7, 6, 3)


def test_explicit_null_clears_a_single_field(authed):
    day = iso(T)
    authed.patch(f"/api/checkins/{day}", json={"mood": 4, "energy": 2})
    authed.patch(f"/api/checkins/{day}", json={"mood": None})
    row = authed.get(f"/api/checkins/{day}").json()
    assert row["mood"] is None and row["energy"] == 2


def test_checkin_ranges_match_ui(authed):
    day = iso(T)
    assert authed.patch(f"/api/checkins/{day}", json={"sleep_hours": 0, "hydration_glasses": 0}).status_code == 200
    assert authed.patch(f"/api/checkins/{day}", json={"sleep_hours": 25}).status_code == 422
    assert authed.patch(f"/api/checkins/{day}", json={"hydration_glasses": 31}).status_code == 422
    assert authed.patch(f"/api/checkins/{day}", json={"mood": 9}).status_code == 422


def test_symptoms_roundtrip_and_comma_safe(authed):
    day = iso(T)
    r = authed.patch(f"/api/checkins/{day}", json={"symptoms": ["cramps, bad", "headache"]})
    assert r.json()["symptoms"] == ["cramps bad", "headache"]


def test_old_entries_not_touched_by_new_day(authed):
    old = iso(T - timedelta(days=5))
    authed.patch(f"/api/checkins/{old}", json={"mood": 2})
    authed.patch(f"/api/checkins/{iso(T)}", json={"mood": 5})
    assert authed.get(f"/api/checkins/{old}").json()["mood"] == 2


def test_future_checkin_rejected(authed):
    assert authed.patch(f"/api/checkins/{iso(T + timedelta(days=3))}", json={"mood": 3}).status_code == 422


def test_checkin_yesterday_and_phone_tomorrow_allowed(authed):
    # Logging yesterday (e.g. in bed after midnight for the day just lived) is always allowed.
    assert authed.patch(f"/api/checkins/{iso(T - timedelta(days=1))}", json={"mood": 2}).status_code == 200
    # "Tomorrow" in the stored timezone is allowed as a one-day grace: the phone's date can
    # roll over at its own midnight while the saved timezone is still on yesterday.
    assert authed.patch(f"/api/checkins/{iso(T + timedelta(days=1))}", json={"mood": 3}).status_code == 200
    # ...but genuinely future dates beyond the grace day are still rejected.
    assert authed.patch(f"/api/checkins/{iso(T + timedelta(days=2))}", json={"mood": 3}).status_code == 422


def test_checkin_accepts_device_timezone_header(authed):
    # A valid X-Time-Zone from the device is honoured (and an invalid one falls back safely).
    day = iso(T + timedelta(days=1))
    assert authed.patch(f"/api/checkins/{day}", json={"mood": 4}, headers={"X-Time-Zone": "Pacific/Auckland"}).status_code == 200
    assert authed.patch(f"/api/checkins/{day}", json={"mood": 5}, headers={"X-Time-Zone": "Mars/Olympus"}).status_code == 200
    assert authed.patch(f"/api/checkins/{iso(T + timedelta(days=3))}", json={"mood": 3}, headers={"X-Time-Zone": "Pacific/Auckland"}).status_code == 422


# ---------- periods ----------
def add(c, start, end=None, **kw):
    return c.post("/api/periods", json={"start_date": iso(start), "end_date": iso(end) if end else None, **kw})


def test_future_start_and_end_rejected_on_create_and_update(authed):
    assert add(authed, T + timedelta(days=2)).status_code == 422
    r = add(authed, T - timedelta(days=30), T - timedelta(days=26)); p = r.json()
    body = {"start_date": iso(T + timedelta(days=5)), "version": p["version"]}
    assert authed.put(f"/api/periods/{p['id']}", json=body).status_code == 422
    body = {"start_date": p["start_date"], "end_date": iso(T + timedelta(days=1)), "version": p["version"]}
    assert authed.put(f"/api/periods/{p['id']}", json=body).status_code == 422


def test_overlap_rejected_on_create_and_update(authed):
    a = add(authed, T - timedelta(days=40), T - timedelta(days=36)).json()
    assert add(authed, T - timedelta(days=38), T - timedelta(days=34)).status_code == 409
    b = add(authed, T - timedelta(days=12), T - timedelta(days=8)).json()
    body = {"start_date": iso(T - timedelta(days=37)), "end_date": iso(T - timedelta(days=30)), "version": b["version"]}
    assert authed.put(f"/api/periods/{b['id']}", json=body).status_code == 409
    ok = {"start_date": b["start_date"], "end_date": b["end_date"], "intensity": "light", "version": b["version"]}
    assert authed.put(f"/api/periods/{b['id']}", json=ok).status_code == 200  # editing itself is not an overlap
    assert a["id"]


def test_duration_over_21_days_rejected(authed):
    assert add(authed, T - timedelta(days=60), T - timedelta(days=30)).status_code == 422


def test_open_period_blocks_new_later_period_until_ended(authed):
    add(authed, T - timedelta(days=10))
    assert add(authed, T - timedelta(days=2)).status_code == 409


def test_stale_open_period_does_not_block(authed):
    add(authed, T - timedelta(days=60))
    assert add(authed, T - timedelta(days=3)).status_code == 201


def test_edit_requires_version_and_detects_conflict(authed):
    p = add(authed, T - timedelta(days=20), T - timedelta(days=16)).json()
    assert authed.put(f"/api/periods/{p['id']}", json={"start_date": p["start_date"]}).status_code == 422
    ok = authed.put(f"/api/periods/{p['id']}", json={"start_date": p["start_date"], "end_date": p["end_date"], "version": 1})
    assert ok.status_code == 200 and ok.json()["version"] == 2
    stale = authed.put(f"/api/periods/{p['id']}", json={"start_date": p["start_date"], "version": 1})
    assert stale.status_code == 409


def test_duplicate_start_and_delete(authed):
    p = add(authed, T - timedelta(days=20), T - timedelta(days=16)).json()
    assert add(authed, T - timedelta(days=20)).status_code == 409
    assert authed.delete(f"/api/periods/{p['id']}").status_code == 204 and authed.get("/api/periods").json() == []


def _history(authed, offsets):
    for off in offsets:
        s = T - timedelta(days=off)
        assert add(authed, s, s + timedelta(days=4)).status_code == 201


def test_prediction_outcome_on_time(authed):
    _history(authed, [84, 56, 28])
    r = add(authed, T).json()
    o = r["prediction_outcome"]
    assert o["timing"] == "on_time" and o["difference_days"] == 0 and o["cycle_length"] == 28 and o["average_cycle_length"] == 28.0
    assert o["expected"] == iso(T) and o["actual_start"] == iso(T)


def test_prediction_outcome_early_and_late(authed):
    _history(authed, [84, 56, 28])
    o = add(authed, T - timedelta(days=4)).json()["prediction_outcome"]
    assert o["timing"] == "early" and o["difference_days"] == -4 and o["cycle_length"] == 24


def test_prediction_outcome_late(authed):
    _history(authed, [91, 63, 35])
    o = add(authed, T).json()["prediction_outcome"]
    assert o["timing"] == "late" and o["difference_days"] == 7 and o["cycle_length"] == 35


def test_prediction_outcome_none_without_history_and_in_list(authed):
    r = add(authed, T - timedelta(days=5), T - timedelta(days=1)).json()
    assert r["prediction_outcome"] is None
    assert authed.get("/api/periods").json()[0]["prediction_outcome"] is None


def test_summary_uses_logged_data(authed):
    for i in range(3):
        s = T - timedelta(days=70 - 28 * i)
        assert add(authed, s, s + timedelta(days=4)).status_code == 201
    s = authed.get("/api/cycle/summary").json()
    assert s["average_cycle_length"] == 28.0 and s["next_period"]["confidence"] in ("low", "medium")


# ---------- timezone ----------
def test_user_local_date_beats_server_utc_date(db):
    # 2026-03-10 23:30 UTC is already 2026-03-11 in Berlin (CET, UTC+1)
    clock.set_override(lambda: datetime(2026, 3, 10, 23, 30, tzinfo=timezone.utc))
    c = new_client(); login(c)
    c.post("/api/consent", json={"purpose": "health_data_processing", "granted": True})
    assert c.patch("/api/checkins/2026-03-11", json={"mood": 3}).status_code == 200  # Berlin 'today'
    assert c.patch("/api/checkins/2026-03-12", json={"mood": 3}).status_code == 200  # one-day midnight grace
    assert c.patch("/api/checkins/2026-03-13", json={"mood": 3}).status_code == 422  # beyond the grace day
    assert c.patch("/api/preferences", json={"timezone": "UTC"}).status_code == 200
    assert c.patch("/api/checkins/2026-03-12", json={"mood": 3}).status_code == 422  # UTC today is Mar 10 (+1 grace = Mar 11)
    assert c.patch("/api/checkins/2026-03-11", json={"mood": 3}).status_code == 200  # inside the grace day


def test_invalid_timezone_rejected(authed):
    assert authed.patch("/api/preferences", json={"timezone": "Mars/Olympus"}).status_code == 422


# ---------- consent ----------
def test_writes_blocked_without_consent_reads_allowed(client):
    login(client)
    assert client.get("/api/auth/me").json()["needs_consent"] is True
    assert client.post("/api/periods", json={"start_date": iso(T - timedelta(days=3))}).status_code == 403
    assert client.get("/api/periods").status_code == 200


def test_consent_record_history_version_and_withdrawal(authed):
    c = authed.get("/api/consent").json()
    assert c["version"] and {p["purpose"] for p in c["purposes"]} == {"health_data_processing", "external_ai"}
    assert next(p for p in c["purposes"] if p["purpose"] == "external_ai")["granted"] is False  # no blanket consent
    authed.post("/api/consent", json={"purpose": "external_ai", "granted": True})
    authed.post("/api/consent", json={"purpose": "external_ai", "granted": False})
    h = authed.get("/api/consent").json()["history"]
    assert [x["granted"] for x in h if x["purpose"] == "external_ai"] == [False, True]
    authed.post("/api/consent", json={"purpose": "health_data_processing", "granted": False})
    assert authed.post("/api/periods", json={"start_date": iso(T - timedelta(days=3))}).status_code == 403


def test_old_consent_version_requires_reconsent(authed, db):
    db.query(ConsentRecord).update({"version": "old"}); db.commit()
    assert authed.get("/api/auth/me").json()["needs_consent"] is True
    assert authed.post("/api/periods", json={"start_date": iso(T - timedelta(days=3))}).status_code == 403


# ---------- encryption ----------
def test_notes_and_symptoms_encrypted_at_rest_plain_via_api(authed, db):
    note = "SYNTHETIC private note about cramps"
    authed.post("/api/periods", json={"start_date": iso(T - timedelta(days=3)), "notes": note})
    authed.patch(f"/api/checkins/{iso(T)}", json={"symptoms": ["synthetic-symptom"]})
    raw = db.execute(text("select notes from period_entries")).scalar()
    raw2 = db.execute(text("select symptoms from daily_checkins")).scalar()
    assert raw.startswith("enc:v1:") and note not in raw and "synthetic-symptom" not in raw2
    assert authed.get("/api/periods").json()[0]["notes"] == note


def test_wrong_key_does_not_return_garbage():
    import pytest
    from cryptography.fernet import Fernet
    from app.core import config, crypto
    token = crypto.encrypt("hello")
    old = config.get_settings().notes_encryption_key
    config.get_settings().notes_encryption_key = Fernet.generate_key().decode()
    try:
        with pytest.raises(crypto.EncryptionError):
            crypto.decrypt(token)
    finally:
        config.get_settings().notes_encryption_key = old


# ---------- export & deletion ----------
def test_export_and_delete_require_reauth(authed):
    from app.core import config
    base = clock.now()
    clock.set_override(lambda: base + timedelta(minutes=config.get_settings().reauth_minutes + 1))
    assert authed.get("/api/account/export").status_code == 403 and authed.get("/api/account/export").json()["detail"] == "reauth_required"
    assert authed.post("/api/account/delete", json={"confirm": "DELETE"}).status_code == 403
    assert authed.post("/api/auth/reauth", json={"password": "wrong wrong wrong"}).status_code == 401
    assert authed.post("/api/auth/reauth", json={"password": PW}).status_code == 200
    assert authed.get("/api/account/export").status_code == 200


def test_export_is_complete(authed):
    authed.post("/api/periods", json={"start_date": iso(T - timedelta(days=5)), "notes": "n1"})
    authed.patch(f"/api/checkins/{iso(T)}", json={"mood": 3})
    authed.post("/api/glow/routines", json={"kind": "morning", "name": "cleanser"})
    authed.put("/api/health-profile", json={"allergies_status": "none"})
    d = authed.get("/api/account/export").json()
    for k in ("account", "profile", "preferences", "health_profile", "periods", "checkins", "routine_items", "consent_history", "sessions"):
        assert d[k], k
    assert d["periods"][0]["notes"] == "n1" and d["health_profile"]["allergies_status"] == "none"


def test_delete_account_removes_everything(authed, db):
    authed.post("/api/periods", json={"start_date": iso(T - timedelta(days=5))})
    authed.patch(f"/api/checkins/{iso(T)}", json={"mood": 3})
    item = authed.post("/api/glow/routines", json={"kind": "evening", "name": "serum"}).json()
    authed.put("/api/glow/completions", json={"item_id": item["id"], "day": iso(T), "done": True})
    authed.put("/api/health-profile", json={"conditions_status": "reported", "conditions_text": "synthetic"})
    assert authed.post("/api/account/delete", json={"confirm": "nope"}).status_code == 422
    r = authed.post("/api/account/delete", json={"confirm": "DELETE"})
    assert r.status_code == 200 and "backups" in r.json()["backup_notice"]
    for table in ("users", "user_profiles", "user_preferences", "period_entries", "daily_checkins", "routine_items",
                  "routine_completions", "consent_records", "health_profiles", "sessions"):
        assert db.execute(text(f"select count(*) from {table}")).scalar() == 0, table
    assert authed.get("/api/auth/me").status_code == 401


# ---------- glow, health profile, insights ----------
def test_routines_crud_and_completion(authed):
    it = authed.post("/api/glow/routines", json={"kind": "morning", "name": "spf", "note": "reapply"}).json()
    assert authed.put("/api/glow/completions", json={"item_id": it["id"], "day": iso(T), "done": True}).status_code == 200
    items = authed.get(f"/api/glow/routines?day={iso(T)}").json()["items"]  # explicit day: immune to a midnight rollover mid-test
    assert items[0]["done"] is True and items[0]["note"] == "reapply"
    authed.put("/api/glow/completions", json={"item_id": it["id"], "day": iso(T), "done": False})
    assert authed.get("/api/glow/routines").json()["items"][0]["done"] is False
    assert authed.patch(f"/api/glow/routines/{it['id']}", json={"name": "spf 50"}).json()["name"] == "spf 50"
    assert authed.post("/api/glow/routines", json={"kind": "bad", "name": "x"}).status_code == 422
    assert authed.delete(f"/api/glow/routines/{it['id']}").status_code == 204


def test_health_profile_distinguishes_unanswered_from_none(authed):
    assert authed.get("/api/health-profile").json()["allergies_status"] == "unanswered"
    authed.put("/api/health-profile", json={"allergies_status": "none"})
    assert authed.get("/api/health-profile").json()["allergies_status"] == "none"
    assert authed.put("/api/health-profile", json={"allergies_status": "none", "allergies_text": "peanuts"}).status_code == 422


def test_insights_honest_when_insufficient(authed):
    d = authed.get("/api/insights").json()
    assert d["cycle_lengths"] == [] and d["phase_patterns"]["available"] is False and "needs at least" in d["phase_patterns"]["reason"]


def test_insights_phase_patterns_only_with_enough_data(authed):
    for i in range(5):
        s = T - timedelta(days=140 - 28 * i)
        authed.post("/api/periods", json={"start_date": iso(s), "end_date": iso(s + timedelta(days=4))})
        for j in range(0, 28, 2):
            authed.patch(f"/api/checkins/{iso(s + timedelta(days=j))}", json={"mood": 3 if j < 14 else 2})
    d = authed.get("/api/insights?days=200").json()
    assert d["phase_patterns"]["available"] and "doesn't show" in d["phase_patterns"]["caveat"]
    for ms in d["phase_patterns"]["by_phase"].values():
        assert all(v["n"] >= 4 for v in ms.values())
