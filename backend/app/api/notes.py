"""Personal notes from Hassan ("Bad day? Note from Hassan").

Reader: any signed-in user (Eman) can fetch ONE note at a time; selection is server-side,
random among approved+active notes not yet viewed in the current rotation, never repeating
the last note when alternatives exist. Views are recorded per user (persisted server-side).

Admin: only the account named by ADMIN_EMAIL (Hassan). New notes are always drafts;
nothing Hassan writes is ever auto-approved, rewritten, or AI-generated.
"""
import random
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.api.deps import current_user, require_admin
from app.core import clock
from app.database.session import get_db
from app.models import PersonalNote, PersonalNoteView, User
from app.schemas import NoteCreateIn, NotePatchIn

router = APIRouter(tags=["personal-notes"])


def select_next_note(db: Session, user: User) -> PersonalNote | None:
    available = db.scalars(
        select(PersonalNote).where(PersonalNote.status == "active", PersonalNote.is_active.is_(True))
    ).all()
    if not available:
        return None
    views = db.scalars(
        select(PersonalNoteView).where(PersonalNoteView.user_id == user.id)
        .order_by(PersonalNoteView.viewed_at.desc())
    ).all()
    viewed_ids = {v.note_id for v in views}
    candidates = [n for n in available if n.id not in viewed_ids] or list(available)  # new rotation when all seen
    if len(candidates) > 1 and views:
        candidates = [n for n in candidates if n.id != views[0].note_id] or candidates
    choice = random.choice(candidates)
    db.add(PersonalNoteView(note_id=choice.id, user_id=user.id, viewed_at=clock.now()))
    db.commit()
    return choice


@router.get("/notes/next")
def next_note(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """One note, only when she asks. Returns {note: null} when none are active yet."""
    note = select_next_note(db, user)
    if note is None:
        return {"note": None}
    return {"note": {"id": str(note.id), "content": note.content}}


def _out(db: Session, n: PersonalNote, counts: dict) -> dict:
    return {
        "id": str(n.id), "content": n.content, "category": n.category, "status": n.status,
        "is_active": bool(n.is_active),
        "approved_at": n.approved_at.isoformat() if n.approved_at else None,
        "created_at": n.created_at.isoformat() if n.created_at else None,
        "updated_at": n.updated_at.isoformat() if n.updated_at else None,
        "view_count": counts.get(n.id, 0),
    }


def _counts(db: Session) -> dict:
    rows = db.execute(
        select(PersonalNoteView.note_id, func.count()).group_by(PersonalNoteView.note_id)
    ).all()
    return {nid: int(c) for nid, c in rows}


def _own(db: Session, nid: str) -> PersonalNote:
    try:
        key = uuid.UUID(nid)
    except ValueError:
        raise HTTPException(404, "not found")
    n = db.get(PersonalNote, key)
    if not n:
        raise HTTPException(404, "not found")
    return n


def _apply_status(note: PersonalNote, status: str) -> None:
    if status in ("approved", "active") and note.approved_at is None:
        note.approved_at = clock.now()
    note.status = status
    note.is_active = status == "active"


@router.get("/admin/notes")
def list_notes(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    counts = _counts(db)
    rows = db.scalars(select(PersonalNote).order_by(PersonalNote.created_at, PersonalNote.id)).all()
    return [_out(db, n, counts) for n in rows]


@router.post("/admin/notes", status_code=201)
def create_note(body: NoteCreateIn, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    if not body.content.strip():
        raise HTTPException(422, "the note is empty")
    n = PersonalNote(content=body.content, category=body.category, status="draft", is_active=False)
    db.add(n); db.commit(); db.refresh(n)
    return _out(db, n, {})


@router.patch("/admin/notes/{nid}")
def edit_note(nid: str, body: NotePatchIn, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    n = _own(db, nid)
    for field in body.model_fields_set:
        value = getattr(body, field)
        if value is None:
            continue
        if field == "content":
            if not value.strip():
                raise HTTPException(422, "the note is empty")
            n.content = value  # stored verbatim
        elif field == "category":
            n.category = value
        elif field == "status":
            _apply_status(n, value)
    db.commit(); db.refresh(n)
    return _out(db, n, _counts(db))


@router.delete("/admin/notes/{nid}", status_code=204)
def delete_note(nid: str, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    n = _own(db, nid)
    db.execute(delete(PersonalNoteView).where(PersonalNoteView.note_id == n.id))
    db.delete(n); db.commit()
