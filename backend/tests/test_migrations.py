"""Runs the REAL migrations (not metadata.create_all) and exercises the API on the migrated schema.
This exists because the model and the migrated schema once disagreed on a CHECK constraint (theme 'neutral'), which
`alembic check` cannot detect."""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND = Path(__file__).resolve().parents[1]


def _env(db_url):
    return {**os.environ, "DATABASE_URL": db_url}


def _alembic(db_url, *args):
    return subprocess.run([sys.executable, "-m", "alembic", *args], cwd=BACKEND, env=_env(db_url), capture_output=True, text=True)


def test_every_theme_the_api_accepts_saves_on_a_migrated_database():
    from app.main import create_app
    from tests.conftest import EMAIL, PW
    d = tempfile.mkdtemp(); url = "sqlite:///" + os.path.join(d, "m.db")
    r = _alembic(url, "upgrade", "head"); assert r.returncode == 0, r.stderr
    # run the app against the migrated file
    from app.core import config
    from app.database import session as dbsession
    old_url, old_engine, old_session = config.get_settings().database_url, dbsession._engine, dbsession._Session
    config.get_settings().database_url = url; dbsession._engine = None
    try:
        from sqlalchemy.orm import Session
        from app.cli import create_user
        with Session(dbsession.get_engine()) as s:
            create_user(s, EMAIL, PW, "Synthetic")
        c = TestClient(create_app(), client=("10.1.1.1", 5000))
        tok = c.post("/api/auth/login", json={"email": EMAIL, "password": PW}).json()["csrf_token"]
        c.headers["X-CSRF-Token"] = tok
        for theme in ("menstrual", "follicular", "ovulatory", "luteal", "ivory", "auto"):
            res = c.patch("/api/preferences", json={"theme_mode": theme})
            assert res.status_code == 200 and res.json()["theme_mode"] == theme, (theme, res.text)
        assert c.patch("/api/preferences", json={"theme_mode": "neutral"}).status_code == 422
    finally:
        config.get_settings().database_url = old_url; dbsession._engine = old_engine; dbsession._Session = old_session  # restore BOTH, or later tests talk to the temp DB


def test_0006_seeds_daily_checkin_reminder_and_allows_prediction_updated():
    import sqlite3
    d = tempfile.mkdtemp(); url = "sqlite:///" + os.path.join(d, "m6.db"); path = os.path.join(d, "m6.db")
    assert _alembic(url, "upgrade", "0005").returncode == 0
    con = sqlite3.connect(path)
    con.execute("PRAGMA foreign_keys=OFF")
    con.execute("INSERT INTO users (id,email,password_hash,is_active,created_at,updated_at) VALUES ('11111111111111111111111111111111','a@example.com','x',1,'2026-01-01','2026-01-01')")
    con.commit(); con.close()
    assert _alembic(url, "upgrade", "head").returncode == 0
    con = sqlite3.connect(path)
    rows = con.execute("SELECT kind, time_local, enabled FROM reminders").fetchall()
    assert rows == [("daily_checkin", "21:00", 1)]  # seeded nightly nudge for the existing account
    # the widened CHECK now accepts the prediction_updated kind
    con.execute("INSERT INTO reminders (id,user_id,kind,time_local,recurrence,offset_days,enabled,created_at,updated_at)"
                " VALUES ('22222222222222222222222222222222','11111111111111111111111111111111','prediction_updated','09:00','event',0,1,'2026-01-01','2026-01-01')")
    con.commit()
    con.execute("DELETE FROM reminders WHERE kind='prediction_updated'"); con.commit(); con.close()
    # downgrade removes the seeded reminder and narrows the constraint again
    assert _alembic(url, "downgrade", "0005").returncode == 0
    con = sqlite3.connect(path)
    assert con.execute("SELECT count(*) FROM reminders").fetchone()[0] == 0
    raised = False
    try:
        con.execute("INSERT INTO reminders (id,user_id,kind,time_local,recurrence,offset_days,enabled,created_at,updated_at)"
                    " VALUES ('33333333333333333333333333333333','11111111111111111111111111111111','prediction_updated','09:00','event',0,1,'2026-01-01','2026-01-01')")
    except sqlite3.IntegrityError:
        raised = True
    assert raised
    con.close()
    assert _alembic(url, "upgrade", "head").returncode == 0


def test_legacy_neutral_rows_are_converted_to_ivory_and_downgrade_works():
    import sqlite3
    d = tempfile.mkdtemp(); url = "sqlite:///" + os.path.join(d, "m.db"); path = os.path.join(d, "m.db")
    assert _alembic(url, "upgrade", "0002").returncode == 0
    con = sqlite3.connect(path)
    con.execute("PRAGMA foreign_keys=OFF")
    con.execute("INSERT INTO users (id,email,password_hash,is_active,created_at,updated_at) VALUES ('11111111111111111111111111111111','a@example.com','x',1,'2026-01-01','2026-01-01')")
    con.execute("INSERT INTO user_preferences (id,user_id,theme_mode,reduce_motion,timezone,created_at,updated_at) VALUES ('22222222222222222222222222222222','11111111111111111111111111111111','luteal',0,'Europe/Berlin','2026-01-01','2026-01-01')")
    con.commit()
    # the old constraint rejects neutral (this is the bug the migration fixes)
    try:
        con.execute("UPDATE user_preferences SET theme_mode='neutral'"); raised = False
    except sqlite3.IntegrityError:
        raised = True
    assert raised
    con.execute("UPDATE user_preferences SET theme_mode='luteal'"); con.commit(); con.close()
    assert _alembic(url, "upgrade", "head").returncode == 0
    con = sqlite3.connect(path)
    assert con.execute("SELECT theme_mode FROM user_preferences").fetchone()[0] == "luteal"  # existing data preserved
    con.execute("UPDATE user_preferences SET theme_mode='ivory'"); con.commit(); con.close()
    assert _alembic(url, "downgrade", "0002").returncode == 0
    con = sqlite3.connect(path)
    assert con.execute("SELECT theme_mode FROM user_preferences").fetchone()[0] == "auto"
    con.close()
    assert _alembic(url, "upgrade", "head").returncode == 0


def test_0007_seeds_hassans_15_approved_notes_verbatim():
    import importlib
    import sqlite3
    d = tempfile.mkdtemp(); url = "sqlite:///" + os.path.join(d, "m7.db"); path = os.path.join(d, "m7.db")
    assert _alembic(url, "upgrade", "0006").returncode == 0
    assert _alembic(url, "upgrade", "head").returncode == 0
    con = sqlite3.connect(path)
    rows = con.execute("SELECT content, category, status, is_active FROM personal_notes ORDER BY created_at, rowid").fetchall()
    assert len(rows) == 15
    content = {r[0] for r in rows}
    # exact-text spot checks (double spaces, ' :))', missing apostrophes, HAHAHAHA runs)
    assert "just a little reminder that youll be in my bloodstream soon . thats it. thats the entire announcement. you may now continue with your day :))" in content
    assert "eman, you dont need to have everything figured out right now. youre allowed to take your time. genuinely, you're doing okay :))" in content
    assert "not every dictator has a great day everyday eman. what matters is making sure your citizens suffer equally HAHAHAHAHA. okay jokes aside, im here for you :))" in content
    assert "bad day eman? its okay:)) im here for you, always a text away. you dont have to figure everything out today. one thing at a time, yeah?" in content
    # all 15 notes are approved by Hassan and live; nothing else is seeded
    active = [r for r in rows if r[2] == "active" and r[3] == 1]
    assert len(active) == 15
    assert sum(1 for r in rows if r[2] == "draft" or not r[3]) == 0
    assert con.execute("SELECT count(*) FROM personal_notes WHERE approved_at IS NOT NULL").fetchone()[0] == 15
    # category counts: 3 / 3 / 3 / 2 / 4
    from collections import Counter
    assert Counter(r[1] for r in rows) == {"bad_day": 3, "feeling_low": 3, "need_laugh": 3, "overthinking": 2, "just_because": 4}
    con.close()
    # forward-only downgrade works and is clean
    assert _alembic(url, "downgrade", "0006").returncode == 0
    con = sqlite3.connect(path)
    assert con.execute("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'personal_note%'").fetchall() == []
    con.close()
    assert _alembic(url, "upgrade", "head").returncode == 0
