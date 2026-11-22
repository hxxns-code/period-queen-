import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.api.deps import current_user, require_consent
from app.core.tz import user_today
from app.database.session import get_db
from app.models import RoutineCompletion, RoutineItem, User
from app.schemas import CompletionIn, RoutineItemIn, RoutineItemPatch

router = APIRouter(prefix="/glow", tags=["glow"])
MAX_ITEMS = 40


def _out(r: RoutineItem, done: bool) -> dict:
    return {"id": str(r.id), "kind": r.kind, "name": r.name, "note": r.note, "done": done}


def _own(db: Session, user: User, item_id: str) -> RoutineItem:
    try:
        r = db.get(RoutineItem, uuid.UUID(item_id))
    except ValueError:
        r = None
    if not r or r.user_id != user.id:
        raise HTTPException(404, "not found")
    return r


@router.get("/routines")
def list_routines(day: date | None = None, user: User = Depends(current_user), db: Session = Depends(get_db)):
    day = day or user_today(user)
    items = db.scalars(select(RoutineItem).where(RoutineItem.user_id == user.id).order_by(RoutineItem.position, RoutineItem.created_at)).all()
    done = set(db.scalars(select(RoutineCompletion.item_id).where(RoutineCompletion.user_id == user.id, RoutineCompletion.day == day)))
    return {"day": day.isoformat(), "items": [_out(r, r.id in done) for r in items]}


@router.post("/routines", status_code=201)
def add_item(body: RoutineItemIn, user: User = Depends(require_consent), db: Session = Depends(get_db)):
    n = db.scalar(select(func.count()).select_from(RoutineItem).where(RoutineItem.user_id == user.id)) or 0
    if n >= MAX_ITEMS:
        raise HTTPException(422, f"you can keep up to {MAX_ITEMS} routine items")
    r = RoutineItem(user_id=user.id, position=n, **body.model_dump())
    db.add(r); db.commit()
    return _out(r, False)


@router.patch("/routines/{item_id}")
def edit_item(item_id: str, body: RoutineItemPatch, user: User = Depends(require_consent), db: Session = Depends(get_db)):
    r = _own(db, user, item_id)
    for k in body.model_fields_set:
        setattr(r, k, getattr(body, k))
    db.commit()
    return _out(r, False)


@router.delete("/routines/{item_id}", status_code=204)
def delete_item(item_id: str, user: User = Depends(require_consent), db: Session = Depends(get_db)):
    db.delete(_own(db, user, item_id)); db.commit()


@router.put("/completions")
def set_completion(body: CompletionIn, user: User = Depends(require_consent), db: Session = Depends(get_db)):
    r = _own(db, user, body.item_id)
    if body.day > user_today(user):
        raise HTTPException(422, "can't tick off a future day")
    db.execute(delete(RoutineCompletion).where(RoutineCompletion.item_id == r.id, RoutineCompletion.day == body.day))
    if body.done:
        db.add(RoutineCompletion(user_id=user.id, item_id=r.id, day=body.day))
    db.commit()
    return {"item_id": item_id_str(r), "day": body.day.isoformat(), "done": body.done}


def item_id_str(r: RoutineItem) -> str:
    return str(r.id)
