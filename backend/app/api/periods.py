import uuid
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import current_user, require_consent
from app.core.tz import user_today
from app.database.session import get_db
from app.models import PeriodEntry, User
from app.modules.cycle_tracking.engine import Period, summarise
from app.schemas import PeriodIn, PeriodOut

router = APIRouter(tags=["cycle"])
STALE_OPEN_DAYS = 21  # an open period older than this is treated as forgotten, so it no longer blocks new entries


def validate_period(db: Session, user: User, body: PeriodIn, exclude: uuid.UUID | None = None) -> None:
    """Rules shared by create and update."""
    today = user_today(user)
    if body.start_date > today:
        raise HTTPException(422, "the start date can't be in the future")
    if body.end_date and body.end_date > today:
        raise HTTPException(422, "the end date can't be in the future")
    others = [p for p in db.scalars(select(PeriodEntry).where(PeriodEntry.user_id == user.id)) if p.id != exclude]
    new_end = body.end_date or body.start_date  # an open period only claims its start day for overlap purposes
    for p in others:
        p_end = p.end_date or p.start_date
        if body.start_date <= p_end and p.start_date <= new_end:
            raise HTTPException(409, f"this overlaps a period you logged ({p.start_date.isoformat()}"
                                     f"{' to ' + p.end_date.isoformat() if p.end_date else ''}). edit that one instead.")
        if p.end_date is None and p.start_date < body.start_date and (today - p.start_date).days <= STALE_OPEN_DAYS:
            raise HTTPException(409, f"the period starting {p.start_date.isoformat()} has no end date yet. add its end date first.")


@router.get("/periods", response_model=list[PeriodOut])
def list_periods(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return db.scalars(select(PeriodEntry).where(PeriodEntry.user_id == user.id).order_by(PeriodEntry.start_date.desc())).all()


@router.post("/periods", response_model=PeriodOut, status_code=201)
def create_period(body: PeriodIn, user: User = Depends(require_consent), db: Session = Depends(get_db)):
    validate_period(db, user, body)
    p = PeriodEntry(user_id=user.id, **body.model_dump(exclude={"version"}))
    db.add(p)
    try:
        db.commit()
    except IntegrityError:
        db.rollback(); raise HTTPException(409, "a period starting on that date already exists")
    return p


def _own(db: Session, user: User, pid: str) -> PeriodEntry:
    try:
        key = uuid.UUID(pid)
    except ValueError:
        raise HTTPException(404, "not found")
    p = db.get(PeriodEntry, key)
    if not p or p.user_id != user.id:
        raise HTTPException(404, "not found")
    return p


@router.put("/periods/{pid}", response_model=PeriodOut)
def update_period(pid: str, body: PeriodIn, user: User = Depends(require_consent), db: Session = Depends(get_db)):
    p = _own(db, user, pid)
    if body.version is None:
        raise HTTPException(422, "version is required when editing so changes from another device aren't overwritten")
    if body.version != p.version:
        raise HTTPException(409, "this entry was changed elsewhere. reload it and try again.")
    validate_period(db, user, body, exclude=p.id)
    for k, v in body.model_dump(exclude={"version"}).items():
        setattr(p, k, v)
    p.version += 1
    db.commit()
    return p


@router.delete("/periods/{pid}", status_code=204)
def delete_period(pid: str, user: User = Depends(require_consent), db: Session = Depends(get_db)):
    db.delete(_own(db, user, pid)); db.commit()


@router.get("/cycle/summary")
def cycle_summary(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(PeriodEntry).where(PeriodEntry.user_id == user.id)).all()
    prof = user.profile
    return summarise([Period(r.start_date, r.end_date) for r in rows], user_today(user),
                     prof.typical_cycle_length if prof else None, prof.typical_period_length if prof else None)
