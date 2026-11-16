from datetime import date, timedelta


def test_protected_endpoints_require_login(client):
    for path in ["/api/periods", "/api/profile", "/api/cycle/summary", "/api/checkins", "/api/account/export"]:
        assert client.get(path).status_code == 401


def test_no_registration_endpoint(client):
    assert client.post("/api/auth/register", json={}).status_code in (404, 405)


def test_login_wrong_password_and_rate_limit(client):
    for _ in range(5):
        assert client.post("/api/auth/login", json={"email": "eman@example.com", "password": "nope"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "eman@example.com", "password": "nope"}).status_code == 429


def test_cookie_flags_and_csrf(client):
    r = client.post("/api/auth/login", json={"email": "eman@example.com", "password": "correct horse battery"})
    assert "httponly" in r.headers["set-cookie"].lower()
    assert client.post("/api/periods", json={"start_date": "2026-01-01"}).status_code == 403  # missing csrf header


def test_no_store_header(client):
    assert client.get("/api/health").headers["cache-control"] == "no-store"


def test_period_crud_and_summary(authed):
    d0 = date.today() - timedelta(days=60)
    ids = []
    for i in range(3):
        s = d0 + timedelta(days=28 * i)
        r = authed.post("/api/periods", json={"start_date": s.isoformat(), "end_date": (s + timedelta(days=4)).isoformat(), "intensity": "medium"})
        assert r.status_code == 201, r.text
        ids.append(r.json()["id"])
    assert authed.post("/api/periods", json={"start_date": d0.isoformat()}).status_code == 409
    assert authed.post("/api/periods", json={"start_date": "2026-02-10", "end_date": "2026-02-01"}).status_code == 422
    assert authed.get("/api/cycle/summary").json()["average_cycle_length"] == 28.0
    r = authed.put(f"/api/periods/{ids[0]}", json={"start_date": d0.isoformat(), "end_date": (d0 + timedelta(days=5)).isoformat()})
    assert r.status_code == 200
    assert authed.delete(f"/api/periods/{ids[0]}").status_code == 204
    assert len(authed.get("/api/periods").json()) == 2


def test_future_period_rejected(authed):
    assert authed.post("/api/periods", json={"start_date": (date.today() + timedelta(days=3)).isoformat()}).status_code == 422


def test_checkin_upsert_allows_skips(authed):
    today = date.today().isoformat()
    r = authed.put("/api/checkins", json={"day": today, "mood": 4, "symptoms": ["cramps"]})
    assert r.status_code == 200 and r.json()["energy"] is None
    authed.put("/api/checkins", json={"day": today, "mood": 2})
    rows = authed.get("/api/checkins").json()
    assert len(rows) == 1 and rows[0]["mood"] == 2
    assert authed.put("/api/checkins", json={"day": today, "mood": 9}).status_code == 422


def test_profile_prefs_export_delete(authed):
    assert authed.put("/api/profile", json={"display_name": "Eman", "typical_cycle_length": 30}).status_code == 200
    assert authed.put("/api/profile", json={"typical_cycle_length": 5}).status_code == 422
    assert authed.patch("/api/preferences", json={"theme_mode": "luteal"}).json()["theme_mode"] == "luteal"
    assert authed.patch("/api/preferences", json={"theme_mode": "neon"}).status_code == 422
    assert authed.get("/api/account/export").json()["profile"]["typical_cycle_length"] == 30
    assert authed.delete("/api/account").status_code == 204


def test_quran_and_ai_are_honest(authed):
    assert authed.get("/api/quran/daily").json() == {"verse": None, "available": False}
    assert authed.get("/api/companion/status").json()["enabled"] is False
