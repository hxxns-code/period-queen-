from datetime import date, timedelta

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import current_user, require_consent
from app.core.tz import today_in_timezone, user_today
from app.database.session import get_db
from app.models import DailyCheckIn, User
from app.schemas import CheckInOut, CheckInPatch

router = APIRouter(tags=["check-ins"])


@router.get("/checkins", response_model=list[CheckInOut])
def list_checkins(limit: int = 90, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return db.scalars(select(DailyCheckIn).where(DailyCheckIn.user_id == user.id)
                      .order_by(DailyCheckIn.day.desc()).limit(max(1, min(limit, 365)))).all()


@router.get("/checkins/{day}")
def get_checkin(day: date, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = db.scalar(select(DailyCheckIn).where(DailyCheckIn.user_id == user.id, DailyCheckIn.day == day))
    return CheckInOut.model_validate(row) if row else CheckInOut(day=day)


@router.patch("/checkins/{day}", response_model=CheckInOut)
def patch_checkin(day: date, body: CheckInPatch, user: User = Depends(require_consent), db: Session = Depends(get_db),
                  x_time_zone: str | None = Header(default=None, alias="X-Time-Zone")):
    """Merge: only the fields sent are changed; an explicit null clears that field; everything else is kept.

    The latest allowed day is 'today' in the user's stored timezone or in the device's timezone
    (sent by the app as X-Time-Zone), whichever is later, plus a one-day grace. That grace covers
    the hour after phone-midnight in bed, when the phone's date has rolled over but the stored
    timezone still thinks it is yesterday. Any past day (e.g. logging yesterday this morning) is
    always allowed.
    """
    latest = user_today(user)
    device_today = today_in_timezone(x_time_zone)
    if device_today and device_today > latest:
        latest = device_today
    if day > latest + timedelta(days=1):
        raise HTTPException(422, "check-in date can't be in the future")
    row = db.scalar(select(DailyCheckIn).where(DailyCheckIn.user_id == user.id, DailyCheckIn.day == day))
    if row is None:
        row = DailyCheckIn(user_id=user.id, day=day)
        db.add(row)
    for field in body.model_fields_set:
        value = getattr(body, field)
        setattr(row, field, (",".join(value) or None) if field == "symptoms" and value is not None else value)
    db.commit()
    return CheckInOut.model_validate(row)
