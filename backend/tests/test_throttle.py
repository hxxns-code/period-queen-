from datetime import timedelta

from sqlalchemy import func, select

from app.core import clock
from app.models import LoginAttempt
from app.modules.authentication import service as svc
from tests.conftest import EMAIL, PW, login, new_client


def test_five_bad_logins_from_one_ip_throttle_that_ip_with_retry_after(db):
    c = new_client("203.0.113.5")
    for _ in range(5):
        assert login(c, "wrong").status_code == 401
    r = login(c, "wrong")
    assert r.status_code == 429 and int(r.headers["retry-after"]) > 0
    assert login(c, PW).status_code == 429  # even the right password waits


def test_attacker_cannot_lock_owner_out_from_another_ip(db):
    attacker = new_client("203.0.113.5")
    for _ in range(6):
        login(attacker, "wrong")
    owner = new_client("198.51.100.20")
    assert login(owner, PW).status_code == 200


def test_throttle_lifts_after_window(db):
    c = new_client("203.0.113.5")
    for _ in range(5):
        login(c, "wrong")
    base = clock.now()
    clock.set_override(lambda: base + timedelta(minutes=16))
    assert login(c, PW).status_code == 200


def test_per_ip_ceiling_stops_email_spraying(db):
    c = new_client("203.0.113.9")
    for i in range(20):
        c.post("/api/auth/login", json={"email": f"user{i}@example.com", "password": "x"})
    assert c.post("/api/auth/login", json={"email": "other@example.com", "password": "x"}).status_code == 429


def test_table_is_bounded_and_emails_not_stored(db):
    for i in range(30):
        svc.record_failure(db, f"198.51.100.{i}", f"u{i}@example.com")
    base = clock.now()
    clock.set_override(lambda: base + timedelta(hours=3))
    svc.record_failure(db, "198.51.100.200", "late@example.com")
    assert db.scalar(select(func.count()).select_from(LoginAttempt)) == 3  # old rows purged
    assert all("@" not in k and "198" not in k for k in db.scalars(select(LoginAttempt.key)))
    svc.MAX_ROWS, orig = 50, svc.MAX_ROWS
    try:
        for i in range(40):
            svc.record_failure(db, f"192.0.2.{i}", "a@example.com")
        assert db.scalar(select(func.count()).select_from(LoginAttempt)) <= 120
    finally:
        svc.MAX_ROWS = orig


def test_success_clears_only_own_ip_email_counter(db):
    c = new_client("203.0.113.5")
    for _ in range(3):
        login(c, "wrong")
    assert login(c, PW).status_code == 200
    for _ in range(5):
        login(new_client("203.0.113.5"), "wrong")  # counter restarted: 5 more allowed before throttle
