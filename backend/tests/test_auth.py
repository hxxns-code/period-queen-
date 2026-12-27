from datetime import timedelta

from app.core import clock
from tests.conftest import EMAIL, PW, login, new_client


def test_protected_endpoints_require_login(client):
    for path in ["/api/periods", "/api/profile", "/api/cycle/summary", "/api/checkins", "/api/insights", "/api/glow/routines", "/api/consent"]:
        assert client.get(path).status_code == 401, path


def test_no_registration_endpoint(client):
    assert client.post("/api/auth/register", json={}).status_code in (404, 405)


def test_session_cookie_flags_and_opaque_token(client):
    r = client.post("/api/auth/login", json={"email": EMAIL, "password": PW})
    sc = [h for h in r.headers.get_list("set-cookie") if h.startswith("pq_session=")][0].lower()
    assert "httponly" in sc and "samesite=lax" in sc
    assert client.cookies.get("pq_session").count(".") == 0  # random token, not a JWT


def test_csrf_required_on_writes(client):
    client.post("/api/auth/login", json={"email": EMAIL, "password": PW})
    assert client.post("/api/consent", json={"purpose": "external_ai", "granted": False}).status_code == 403


def test_logout_revokes_token_replay_rejected(authed):
    token = authed.cookies.get("pq_session")
    assert authed.get("/api/auth/me").status_code == 200
    assert authed.post("/api/auth/logout").status_code == 200
    replay = new_client()
    replay.cookies.set("pq_session", token)
    assert replay.get("/api/auth/me").status_code == 401


def test_login_rotates_session(client):
    login(client); first = client.cookies.get("pq_session")
    login(client); second = client.cookies.get("pq_session")
    assert first != second
    stale = new_client(); stale.cookies.set("pq_session", first)
    assert stale.get("/api/auth/me").status_code == 401


def test_absolute_and_idle_expiry(authed):
    base = clock.now()
    clock.set_override(lambda: base + timedelta(days=8))  # idle > 7 days
    assert authed.get("/api/auth/me").status_code == 401


def test_session_survives_normal_use_within_idle(authed):
    base = clock.now()
    clock.set_override(lambda: base + timedelta(days=6))
    assert authed.get("/api/auth/me").status_code == 200


def test_logout_all_revokes_other_devices(authed):
    other = new_client("10.0.0.9"); login(other)
    assert other.get("/api/auth/me").status_code == 200
    assert authed.post("/api/auth/logout-all").status_code == 200
    assert other.get("/api/auth/me").status_code == 401


def test_change_password_revokes_other_sessions(authed):
    other = new_client("10.0.0.9"); login(other)
    r = authed.post("/api/auth/change-password", json={"current_password": PW, "new_password": "another long password 9"})
    assert r.status_code == 200
    authed.headers["X-CSRF-Token"] = r.json()["csrf_token"]
    assert other.get("/api/auth/me").status_code == 401
    assert authed.get("/api/auth/me").status_code == 200
    assert login(new_client("10.0.0.7"), PW).status_code == 401
    assert login(new_client("10.0.0.7"), "another long password 9").status_code == 200


def test_change_password_needs_current_password(authed):
    assert authed.post("/api/auth/change-password", json={"current_password": "nope nope nope", "new_password": "another long password 9"}).status_code == 401


def test_no_store_and_security_headers(client):
    h = client.get("/api/health").headers
    assert h["cache-control"] == "no-store" and h["x-frame-options"] == "DENY" and "default-src 'none'" in h["content-security-policy"]


def test_validation_errors_do_not_echo_input(authed):
    secret = "SYNTHETIC-PRIVATE-NOTE-" + "x" * 2100
    r = authed.post("/api/periods", json={"start_date": "2026-01-01", "notes": secret})
    assert r.status_code == 422 and "SYNTHETIC-PRIVATE-NOTE" not in r.text


def test_jwt_session_token_round_trip():
    # Regression: make_session_token previously referenced a non-existent
    # `session_hours` setting, so it would raise AttributeError if ever called.
    from app.core.security import make_session_token, read_session_token
    token = make_session_token("some-user-id", "csrf-abc")
    data = read_session_token(token)
    assert data["sub"] == "some-user-id"
    assert data["csrf"] == "csrf-abc"
