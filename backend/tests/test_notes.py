"""Personal notes ("Bad day? Note from Hassan"): reader rotation + Hassan-only admin."""
import pytest

from app.cli import create_admin_user, create_user
from app.core import config
from app.models import PersonalNote, PersonalNoteView
from tests.conftest import PW, login, new_client

ADMIN_EMAIL = "hassan@example.com"
ADMIN_PW = "hassan admin password 42"


@pytest.fixture()
def admin(db, monkeypatch):
    monkeypatch.setattr(config.get_settings(), "admin_email", ADMIN_EMAIL)
    create_admin_user(db, ADMIN_EMAIL, ADMIN_PW, "Hassan")
    c = new_client("10.0.0.2")
    r = c.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})
    assert r.status_code == 200, r.text
    c.headers["X-CSRF-Token"] = r.json()["csrf_token"]
    return c


def make_note(admin, content="eman test note :))", category="just_because", activate=True):
    n = admin.post("/api/admin/notes", json={"content": content, "category": category}).json()
    if activate:
        n = admin.patch(f"/api/admin/notes/{n['id']}", json={"status": "approved"}).json()
        n = admin.patch(f"/api/admin/notes/{n['id']}", json={"status": "active"}).json()
    return n


def test_no_active_notes_returns_friendly_null(authed):
    assert authed.get("/api/notes/next").json() == {"note": None}


def test_next_requires_login():
    assert new_client().get("/api/notes/next").status_code == 401


def test_non_admin_cannot_manage_notes(authed, admin):
    make_note(admin)
    assert authed.get("/api/admin/notes").status_code == 404
    assert authed.post("/api/admin/notes", json={"content": "sneaky note"}).status_code == 404
    assert authed.get("/api/auth/me").json()["is_admin"] is False


def test_admin_me_flag_and_drafts_are_invisible(authed, admin):
    assert admin.get("/api/auth/me").json()["is_admin"] is True
    n = make_note(admin, activate=False)
    assert n["status"] == "draft" and n["is_active"] is False and n["approved_at"] is None
    assert authed.get("/api/notes/next").json() == {"note": None}  # draft never shown


def test_approved_note_is_returned_verbatim_and_view_recorded(authed, admin, db):
    text = "hey eman, exactly  as   written :))  keep  my  spacing  HAHAHAHA"
    make_note(admin, content=text)
    r = authed.get("/api/notes/next").json()["note"]
    assert r["content"] == text
    listed = admin.get("/api/admin/notes").json()
    assert listed[0]["view_count"] == 1 and listed[0]["status"] == "active" and listed[0]["approved_at"]


def test_rotation_without_repeats_then_new_rotation_no_immediate_repeat(authed, admin, db):
    ids = {make_note(admin, content=f"note number {i} :))")["id"] for i in range(3)}
    seen = [authed.get("/api/notes/next").json()["note"]["id"] for _ in range(3)]
    assert set(seen) == ids and len(set(seen)) == 3
    fourth = authed.get("/api/notes/next").json()["note"]["id"]
    assert fourth != seen[-1]  # new rotation still avoids an immediate repeat
    assert db.query(PersonalNoteView).count() == 4


def test_archived_note_is_never_shown(authed, admin):
    n = make_note(admin)
    admin.patch(f"/api/admin/notes/{n['id']}", json={"status": "archived"})
    assert authed.get("/api/notes/next").json() == {"note": None}


def test_edit_preserves_exact_text_and_delete_removes(admin):
    n = make_note(admin, content="original :((")
    edited = admin.patch(f"/api/admin/notes/{n['id']}", json={"content": "Edited  BY   hassan :))"}).json()
    assert edited["content"] == "Edited  BY   hassan :))"
    assert admin.delete(f"/api/admin/notes/{n['id']}").status_code == 204
    assert admin.get("/api/admin/notes").json() == []


def test_create_admin_requires_admin_email_setting(db, monkeypatch):
    monkeypatch.setattr(config.get_settings(), "admin_email", ADMIN_EMAIL)
    with pytest.raises(SystemExit):
        create_admin_user(db, "someone-else@example.com", ADMIN_PW, "Nope")
    u = create_admin_user(db, ADMIN_EMAIL, ADMIN_PW, "Hassan")
    assert u.email == ADMIN_EMAIL
    with pytest.raises(SystemExit):  # duplicate
        create_admin_user(db, ADMIN_EMAIL, ADMIN_PW, "Hassan")


def test_notes_survive_in_migrated_schema_counts(authed, admin, db):
    # PersonalNote model is registered on the shared metadata used by the test DB.
    assert db.query(PersonalNote).count() == 0
    make_note(admin)
    assert db.query(PersonalNote).count() == 1
