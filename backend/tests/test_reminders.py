from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from app.api import reminders as rapi
from app.core import clock
from app.models import PushSubscription, Reminder, User
from app.modules.reminders import service
from tests.conftest import new_client

BER = ZoneInfo("Europe/Berlin")
UTC = timezone.utc
T = date.today()
iso = lambda d: d.isoformat()  # noqa: E731


def R(kind="custom", time_local="09:00", recurrence="daily", **kw):
    return Reminder(kind=kind, time_local=time_local, recurrence=recurrence, enabled=kw.pop("enabled", True), offset_days=kw.pop("offset_days", 0), **kw)


def ctx(now_local: datetime, summary=None, checked=False):
    now = now_local.astimezone(UTC)
    return service.Ctx(BER, now, now.astimezone(BER).date(), summary or {"next_period": None}, checked)


def local(y, m, d, hh=0, mm=0):
    return datetime(y, m, d, hh, mm, tzinfo=BER)


# ---------------- due-logic (pure) ----------------
def test_daily_fires_after_its_time_once_per_local_day():
    r = R("custom", "09:00", "daily", title="water")
    assert service.due(r, ctx(local(2026, 11, 18, 8, 59))) is None
    d = service.due(r, ctx(local(2026, 11, 18, 9, 0)))
    assert d and d.key == "2026-11-18" and d.title == "water"
    r.last_key = d.key
    assert service.due(r, ctx(local(2026, 11, 18, 18, 0))) is None  # not twice
    assert service.due(r, ctx(local(2026, 11, 19, 9, 0))).key == "2026-11-19"


def test_late_worker_still_delivers_the_same_local_day_but_never_the_next_morning_for_yesterday():
    r = R("custom", "09:00", "daily", title="x")
    assert service.due(r, ctx(local(2026, 11, 18, 22, 30))).key == "2026-11-18"
    r2 = R("custom", "09:00", "daily", title="x", last_key="2026-11-18")
    assert service.due(r2, ctx(local(2026, 11, 19, 8, 0))) is None  # yesterday's is gone; today's isn't due yet


def test_user_timezone_not_server_utc_decides_the_day():
    r = R("custom", "00:30", "daily", title="x")
    # 23:45 UTC on Mar 10 is 00:45 on Mar 11 in Berlin: the Mar 11 reminder is due
    now = datetime(2026, 3, 10, 23, 45, tzinfo=UTC)
    c = service.Ctx(BER, now, now.astimezone(BER).date(), {"next_period": None}, False)
    assert c.today == date(2026, 3, 11) and service.due(r, c).key == "2026-03-11"
    utc_ctx = service.Ctx(ZoneInfo("UTC"), now, now.date(), {"next_period": None}, False)
    assert service.due(r, utc_ctx).key == "2026-03-10"  # for a UTC user it is still the 10th: a different local day, a different key


def test_dst_fall_back_ambiguous_time_fires_once_that_day():
    # 2026-10-25: Berlin clocks go 03:00 -> 02:00, so 02:30 happens twice
    r = R("custom", "02:30", "daily", title="x")
    fired = 0
    for hour_utc in range(0, 24):
        now = datetime(2026, 10, 25, hour_utc, 5, tzinfo=UTC)
        c = service.Ctx(BER, now, now.astimezone(BER).date(), {"next_period": None}, False)
        d = service.due(r, c)
        if d:
            fired += 1; r.last_key = d.key
    assert fired == 1


def test_dst_spring_forward_nonexistent_time_still_fires_that_day():
    # 2027-03-28: 02:00 -> 03:00 in Berlin, so 02:30 does not exist
    r = R("custom", "02:30", "daily", title="x")
    for hour_utc in range(0, 24):
        now = datetime(2027, 3, 28, hour_utc, 5, tzinfo=UTC)
        c = service.Ctx(BER, now, now.astimezone(BER).date(), {"next_period": None}, False)
        d = service.due(r, c)
        if d:
            r.last_key = d.key; first = now
            break
    else:
        pytest.fail("never fired")
    assert first.astimezone(BER).hour in (3, 4)


def test_wall_clock_time_is_stable_across_dst():
    assert service.at_local(date(2026, 3, 20), "09:00", BER) == datetime(2026, 3, 20, 8, 0, tzinfo=UTC)  # CET = UTC+1
    assert service.at_local(date(2026, 4, 20), "09:00", BER) == datetime(2026, 4, 20, 7, 0, tzinfo=UTC)  # CEST = UTC+2


def test_weekly_and_once():
    w = R("custom", "09:00", "weekly", title="x", weekdays="0,2")  # Mon, Wed
    assert service.due(w, ctx(local(2026, 11, 16, 10))) is not None   # Monday
    assert service.due(w, ctx(local(2026, 11, 17, 10))) is None       # Tuesday
    o = R("custom", "09:00", "once", title="x", once_date=date(2026, 11, 20))
    assert service.due(o, ctx(local(2026, 11, 19, 10))) is None and service.due(o, ctx(local(2026, 11, 20, 10))) is not None
    assert service.due(R("custom", "09:00", "daily", title="x", enabled=False), ctx(local(2026, 11, 18, 10))) is None


def test_daily_checkin_skips_when_already_done():
    r = R("daily_checkin", "20:00")
    d = service.due(r, ctx(local(2026, 11, 18, 20, 5)))
    assert d is not None and d.title == "make sure to log in for today" and "log your check-in for today" in d.body
    assert service.due(r, ctx(local(2026, 11, 18, 20, 5), checked=True)) is None


NEXT = {"next_period": {"earliest": "2026-12-04", "expected": "2026-12-06", "latest": "2026-12-08", "confidence": "medium"}, "status": "between_periods", "last_period_start": "2026-11-08"}


def test_period_upcoming_uses_the_estimate_and_says_so():
    r = R("period_upcoming", "09:00", "event", offset_days=2)
    assert service.due(r, ctx(local(2026, 12, 3, 12), NEXT)) is None
    d = service.due(r, ctx(local(2026, 12, 4, 9, 30), NEXT))
    assert d and d.key == "E:2026-12-06" and "estimate" in d.body and "4 Dec" in d.body
    r.last_key = d.key
    assert service.due(r, ctx(local(2026, 12, 4, 15), NEXT)) is None
    assert service.due(R("period_upcoming", offset_days=2), ctx(local(2026, 12, 4, 12), {"next_period": None})) is None  # no data, no reminder


def test_period_upcoming_not_sent_while_a_period_is_in_progress():
    s = {**NEXT, "status": "period_in_progress"}
    assert service.due(R("period_upcoming", "09:00", "event", offset_days=2), ctx(local(2026, 12, 4, 12), s)) is None


def test_period_check_only_if_nothing_was_logged():
    r = R("period_check", "10:00", "event", offset_days=1)
    assert service.due(r, ctx(local(2026, 12, 7, 11), NEXT)) is not None
    logged = {**NEXT, "last_period_start": "2026-12-06"}
    assert service.due(r, ctx(local(2026, 12, 7, 11), logged)) is None


def test_private_payload_is_generic_detailed_is_specific():
    class P: notification_detail = "private"
    class U: preferences = P()
    rr = R("custom", title="take vitamins"); rr.id = "abc"
    d = service.Due("k", "take vitamins", "with food")
    assert service.payload_for(d, rr, U())["title"] == "period queen" and "vitamins" not in str(service.payload_for(d, rr, U()))
    P.notification_detail = "detailed"
    assert service.payload_for(d, rr, U())["title"] == "take vitamins"


# ---------------- dispatcher ----------------
class Sender:
    def __init__(self, result="ok"): self.result, self.sent = result, []
    def __call__(self, sub, payload): self.sent.append((sub.endpoint, payload)); return self.result


def seed_user(db, detail="private"):
    u = db.query(User).first(); u.preferences.notification_detail = detail; db.commit(); return u


def add_sub(db, u, ep="https://push.example/abc"):
    import hashlib
    s = PushSubscription(user_id=u.id, endpoint_hash=hashlib.sha256(ep.encode()).hexdigest(), endpoint=ep, p256dh="p", auth="a")
    db.add(s); db.commit(); return s


def test_dispatch_sends_once_marks_fired_and_does_not_repeat(db):
    u = seed_user(db); add_sub(db, u)
    db.add(Reminder(user_id=u.id, kind="custom", title="SYNTHETIC-TITLE", time_local="09:00", recurrence="daily", offset_days=0, enabled=True)); db.commit()
    now = local(2026, 11, 18, 10).astimezone(UTC)
    s = Sender()
    st = service.dispatch_due(db, s, now)
    assert st["sent"] == 1 and len(s.sent) == 1 and s.sent[0][1]["title"] == "period queen" and "SYNTHETIC" not in str(s.sent)
    assert service.dispatch_due(db, s, now + timedelta(minutes=5))["sent"] == 0 and len(s.sent) == 1
    assert db.query(Reminder).first().last_key == "2026-11-18"


def test_dispatch_detailed_mode_shows_text(db):
    u = seed_user(db, "detailed"); add_sub(db, u)
    db.add(Reminder(user_id=u.id, kind="custom", title="SYNTHETIC-TITLE", time_local="09:00", recurrence="daily", offset_days=0, enabled=True)); db.commit()
    s = Sender(); service.dispatch_due(db, s, local(2026, 11, 18, 10).astimezone(UTC))
    assert s.sent[0][1]["title"] == "SYNTHETIC-TITLE"


def test_no_subscription_means_not_delivered_and_not_marked_fired(db):
    u = seed_user(db)
    db.add(Reminder(user_id=u.id, kind="custom", title="x", time_local="09:00", recurrence="daily", offset_days=0, enabled=True)); db.commit()
    st = service.dispatch_due(db, Sender(), local(2026, 11, 18, 10).astimezone(UTC))
    assert st["no_subscription"] == 1 and st["sent"] == 0 and db.query(Reminder).first().last_key is None


def test_failed_delivery_is_retried_and_gone_subscriptions_are_removed(db):
    u = seed_user(db); add_sub(db, u)
    db.add(Reminder(user_id=u.id, kind="custom", title="x", time_local="09:00", recurrence="daily", offset_days=0, enabled=True)); db.commit()
    now = local(2026, 11, 18, 10).astimezone(UTC)
    assert service.dispatch_due(db, Sender("error"), now)["failed"] == 1 and db.query(Reminder).first().last_key is None
    assert service.dispatch_due(db, Sender("ok"), now + timedelta(minutes=1))["sent"] == 1  # retried
    db.query(Reminder).update({"last_key": None}); db.commit()
    assert service.dispatch_due(db, Sender("gone"), now + timedelta(minutes=2))["removed"] == 1 and db.query(PushSubscription).count() == 0


def test_once_reminder_disables_itself_after_firing(db):
    u = seed_user(db); add_sub(db, u)
    db.add(Reminder(user_id=u.id, kind="custom", title="x", time_local="09:00", recurrence="once", once_date=date(2026, 11, 18), offset_days=0, enabled=True)); db.commit()
    service.dispatch_due(db, Sender(), local(2026, 11, 18, 10).astimezone(UTC))
    assert db.query(Reminder).first().enabled is False


# ---------------- API ----------------
def test_reminder_crud_validation_and_ownership(authed):
    r = authed.post("/api/reminders", json={"kind": "custom", "title": "stretch", "time_local": "18:30", "recurrence": "weekly", "weekdays": [0, 3]})
    assert r.status_code == 201, r.text
    rid = r.json()["id"]; assert r.json()["next"] and r.json()["weekdays"] == [0, 3]
    assert authed.patch(f"/api/reminders/{rid}", json={"time_local": "07:15", "enabled": False}).json()["enabled"] is False
    assert authed.get("/api/reminders").json()["reminders"][0]["time_local"] == "07:15"
    for bad in ({"kind": "custom", "time_local": "18:30"}, {"kind": "custom", "title": "x", "time_local": "25:99"}, {"kind": "custom", "title": "x", "recurrence": "weekly"},
                {"kind": "custom", "title": "x", "recurrence": "once"}, {"kind": "custom", "title": "x", "recurrence": "once", "once_date": "2000-01-01"}, {"kind": "nonsense"},
                {"kind": "period_upcoming", "offset_days": 99}):
        assert authed.post("/api/reminders", json=bad).status_code == 422, bad
    assert authed.get("/api/reminders-pending").status_code == 200
    assert authed.delete(f"/api/reminders/{rid}").status_code == 204 and authed.get("/api/reminders").json()["reminders"] == []
    assert authed.patch("/api/reminders/not-a-uuid", json={"enabled": True}).status_code == 404


def test_period_reminders_are_created_with_sensible_defaults_and_title_is_encrypted(authed, db):
    from sqlalchemy import text
    a = authed.post("/api/reminders", json={"kind": "period_upcoming"}).json()
    assert a["offset_days"] == 2 and a["recurrence"] == "event"
    authed.post("/api/reminders", json={"kind": "custom", "title": "SYNTHETIC-SECRET-TITLE", "time_local": "09:00"})
    assert "SYNTHETIC" not in " ".join(str(r[0]) for r in db.execute(text("select title from reminders where title is not null")))


def test_reminders_need_consent_to_write(client):
    from tests.conftest import login
    login(client)
    assert client.post("/api/reminders", json={"kind": "daily_checkin"}).status_code == 403


def test_local_delivery_pending_and_ack(authed):
    base = authed.post("/api/reminders", json={"kind": "custom", "title": "x", "time_local": "00:00", "recurrence": "daily"}).json()
    pend = authed.get("/api/reminders-pending").json()
    assert len(pend) == 1 and pend[0]["title"] == "period queen"  # private by default
    assert authed.post(f"/api/reminders/{base['id']}/ack", json={"key": pend[0]["key"]}).status_code == 200
    assert authed.get("/api/reminders-pending").json() == []


def test_notification_status_without_vapid_is_honest(authed):
    s = authed.get("/api/notifications/status").json()
    assert s["push_available"] is False and s["public_key"] is None and "VAPID" in s["setup_hint"]
    assert authed.post("/api/notifications/test").status_code == 503


def vapid_on(monkeypatch):
    from app.core import config
    from app.modules.reminders.webpush import generate_keys
    priv, pub = generate_keys(); s = config.get_settings()
    monkeypatch.setattr(s, "vapid_private_key", priv); monkeypatch.setattr(s, "vapid_public_key", pub); monkeypatch.setattr(s, "vapid_subject", "mailto:test@example.com")
    return pub


def test_subscribe_validation_status_and_unsubscribe(authed, monkeypatch):
    pub = vapid_on(monkeypatch)
    keys = {"p256dh": "BPubKeyxxxxxxxxxxxxxxxxxxxxxxxxxxxx", "auth": "authsecretxxxx"}
    assert authed.post("/api/notifications/subscribe", json={"endpoint": "http://evil.example/x" + "y" * 20, "keys": keys}).status_code == 422
    assert authed.post("/api/notifications/subscribe", json={"endpoint": "https://push.example/abc" + "d" * 20, "keys": {"p256dh": "x"}}).status_code == 422
    ep = "https://push.example/abc" + "d" * 20
    assert authed.post("/api/notifications/subscribe", json={"endpoint": ep, "keys": keys}).status_code == 201
    assert authed.post("/api/notifications/subscribe", json={"endpoint": ep, "keys": keys}).status_code == 201  # idempotent
    s = authed.get("/api/notifications/status").json()
    assert s["push_available"] and s["public_key"] == pub and s["subscriptions"] == 1
    assert authed.post("/api/notifications/unsubscribe", json={"endpoint": ep}).status_code == 200
    assert authed.get("/api/notifications/status").json()["subscriptions"] == 0


def test_test_endpoint_reports_delivery_results(authed, monkeypatch):
    vapid_on(monkeypatch)
    keys = {"p256dh": "BPubKeyxxxxxxxxxxxxxxxxxxxxxxxxxxxx", "auth": "authsecretxxxx"}
    assert authed.post("/api/notifications/test").status_code == 409  # nothing registered
    authed.post("/api/notifications/subscribe", json={"endpoint": "https://push.example/one" + "d" * 20, "keys": keys})
    authed.post("/api/notifications/subscribe", json={"endpoint": "https://push.example/two" + "d" * 20, "keys": keys})
    results = iter(["ok", "gone"])
    authed.app.dependency_overrides[rapi.get_sender] = lambda: (lambda sub, payload: next(results))
    try:
        assert authed.post("/api/notifications/test").json() == {"delivered": 1, "failed": 0, "removed": 1}
    finally:
        authed.app.dependency_overrides.clear()


def test_subscription_belongs_to_one_account_and_is_in_export_and_deleted(authed, db):
    from sqlalchemy import text
    keys = {"p256dh": "BPubKeyxxxxxxxxxxxxxxxxxxxxxxxxxxxx", "auth": "authsecretxxxx"}
    authed.post("/api/notifications/subscribe", json={"endpoint": "https://push.example/one" + "d" * 20, "keys": keys})
    authed.post("/api/reminders", json={"kind": "daily_checkin"})
    exp = authed.get("/api/account/export").json()
    assert len(exp["reminders"]) == 1 and len(exp["push_subscriptions"]) == 1 and "endpoint" not in str(exp["push_subscriptions"])
    assert "authsecretxxxx" not in db.execute(text("select auth from push_subscriptions")).scalar()  # encrypted at rest
    assert authed.post("/api/account/delete", json={"confirm": "DELETE"}).status_code == 200
    for t in ("reminders", "push_subscriptions"):
        assert db.execute(text(f"select count(*) from {t}")).scalar() == 0


def test_notification_detail_preference(authed):
    assert authed.get("/api/preferences").json()["notification_detail"] == "private"
    assert authed.patch("/api/preferences", json={"notification_detail": "detailed"}).json()["notification_detail"] == "detailed"
    assert authed.patch("/api/preferences", json={"notification_detail": "loud"}).status_code == 422
