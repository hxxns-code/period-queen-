from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import CSRF_COOKIE, SESSION_COOKIE, current_user
from app.core import ratelimit
from app.core.config import get_settings
from app.core.security import make_session_token, new_csrf, verify_password
from app.database.session import get_db
from app.models import DailyCheckIn, PeriodEntry, User, UserPreferences, UserProfile
from app.modules.cycle_tracking.engine import Period, summarise
from app.modules.quran.service import verse_for_day
from app.schemas import (CheckInIn, CheckInOut, LoginIn, PeriodIn, PeriodOut, PreferencesIn, PreferencesOut,
                         ProfileIn, ProfileOut)

router = APIRouter(prefix="/api")

# dummy hash keeps login timing similar for unknown emails
_DUMMY = "$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHRzb21lc2FsdA$0000000000000000000000000000000000000000000"


@router.get("/health")
def health():
    return {"status": "ok"}


# ---- auth (no registration endpoint exists; the account is created via `python -m app.cli`) ----
@router.post("/auth/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    key = f"{request.client.host if request.client else 'x'}:{body.email.lower()}"
    if not ratelimit.allow(key):
        raise HTTPException(429, "too many attempts, try again in a few minutes")
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    ok = verify_password(body.password, user.password_hash if user else _DUMMY)
    if not (user and ok and user.is_active):
        raise HTTPException(401, "email or password is incorrect")
    s = get_settings()
    csrf = new_csrf()
    kw = dict(secure=s.is_production, samesite="strict" if s.is_production else "lax", max_age=s.session_hours * 3600, path="/")
    response.set_cookie(SESSION_COOKIE, make_session_token(str(user.id), csrf), httponly=True, **kw)
    response.set_cookie(CSRF_COOKIE, csrf, httponly=False, **kw)
    return {"csrf_token": csrf}


@router.post("/auth/logout")
def logout(response: Response):
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")
    return {"ok": True}


@router.get("/auth/me")
def me(user: User = Depends(current_user)):
    return {"email": user.email, "display_name": user.profile.display_name if user.profile else None}


# ---- profile & preferences ----
@router.get("/profile", response_model=ProfileOut)
def get_profile(user: User = Depends(current_user)):
    return user.profile


@router.put("/profile", response_model=ProfileOut)
def put_profile(body: ProfileIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    for k, v in body.model_dump().items():
        setattr(user.profile, k, v)
    db.add(user.profile); db.commit()
    return user.profile


@router.get("/preferences", response_model=PreferencesOut)
def get_prefs(user: User = Depends(current_user)):
    return user.preferences


@router.patch("/preferences", response_model=PreferencesOut)
def patch_prefs(body: PreferencesIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(user.preferences, k, v)
    db.add(user.preferences); db.commit()
    return user.preferences


# ---- periods ----
@router.get("/periods", response_model=list[PeriodOut])
def list_periods(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return db.scalars(select(PeriodEntry).where(PeriodEntry.user_id == user.id).order_by(PeriodEntry.start_date.desc())).all()


@router.post("/periods", response_model=PeriodOut, status_code=201)
def create_period(body: PeriodIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if body.start_date > date.today():
        raise HTTPException(422, "start date cannot be in the future")
    p = PeriodEntry(user_id=user.id, **body.model_dump())
    db.add(p)
    try:
        db.commit()
    except IntegrityError:
        db.rollback(); raise HTTPException(409, "a period starting on that date already exists")
    return p


def _own(db: Session, user: User, pid: str) -> PeriodEntry:
    import uuid
    try:
        key = uuid.UUID(pid)
    except ValueError:
        raise HTTPException(404, "not found")
    p = db.get(PeriodEntry, key)
    if not p or p.user_id != user.id:
        raise HTTPException(404, "not found")
    return p


@router.put("/periods/{pid}", response_model=PeriodOut)
def update_period(pid: str, body: PeriodIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _own(db, user, pid)
    for k, v in body.model_dump().items():
        setattr(p, k, v)
    try:
        db.commit()
    except IntegrityError:
        db.rollback(); raise HTTPException(409, "a period starting on that date already exists")
    return p


@router.delete("/periods/{pid}", status_code=204)
def delete_period(pid: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(_own(db, user, pid)); db.commit()


@router.get("/cycle/summary")
def cycle_summary(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(PeriodEntry).where(PeriodEntry.user_id == user.id)).all()
    return summarise([Period(r.start_date, r.end_date) for r in rows], date.today(),
                     user.profile.typical_cycle_length if user.profile else None)


# ---- check-ins ----
def _checkin_to_row(user_id, body: CheckInIn, row: DailyCheckIn | None) -> DailyCheckIn:
    row = row or DailyCheckIn(user_id=user_id, day=body.day)
    for k in ("mood", "energy", "pain", "skin", "sleep_hours", "hydration_glasses"):
        setattr(row, k, getattr(body, k))
    row.symptoms = ",".join(body.symptoms) or None
    return row


@router.put("/checkins", response_model=CheckInOut)
def upsert_checkin(body: CheckInIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if body.day > date.today():
        raise HTTPException(422, "check-in date cannot be in the future")
    existing = db.scalar(select(DailyCheckIn).where(DailyCheckIn.user_id == user.id, DailyCheckIn.day == body.day))
    row = _checkin_to_row(user.id, body, existing)
    db.add(row); db.commit()
    return row


@router.get("/checkins", response_model=list[CheckInOut])
def list_checkins(limit: int = 60, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return db.scalars(select(DailyCheckIn).where(DailyCheckIn.user_id == user.id)
                      .order_by(DailyCheckIn.day.desc()).limit(min(limit, 365))).all()


# ---- data export / delete ----
@router.get("/account/export")
def export_data(user: User = Depends(current_user), db: Session = Depends(get_db)):
    periods = db.scalars(select(PeriodEntry).where(PeriodEntry.user_id == user.id)).all()
    checks = db.scalars(select(DailyCheckIn).where(DailyCheckIn.user_id == user.id)).all()
    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "email": user.email,
        "profile": ProfileOut.model_validate(user.profile).model_dump(),
        "preferences": PreferencesOut.model_validate(user.preferences).model_dump(),
        "periods": [PeriodOut.model_validate(p).model_dump(mode="json") for p in periods],
        "checkins": [CheckInOut.model_validate(c).model_dump(mode="json") for c in checks],
    }


@router.delete("/account", status_code=204)
def delete_account(response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.execute(delete(PeriodEntry).where(PeriodEntry.user_id == user.id))
    db.execute(delete(DailyCheckIn).where(DailyCheckIn.user_id == user.id))
    db.delete(user); db.commit()
    response.delete_cookie(SESSION_COOKIE, path="/"); response.delete_cookie(CSRF_COOKIE, path="/")


# ---- quran (curated dataset only) & AI status ----
@router.get("/quran/daily")
def quran_daily(user: User = Depends(current_user)):
    v = verse_for_day(date.today())
    return {"verse": v, "available": v is not None}


@router.get("/companion/status")
def companion_status(user: User = Depends(current_user)):
    s = get_settings()
    return {"enabled": False, "configured_provider": bool(s.ai_provider and s.ai_api_key),
            "message": "the AI companion is not implemented in this build; this is an extension point."}
