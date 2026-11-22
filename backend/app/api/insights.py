from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import current_user
from app.core.tz import user_today
from app.database.session import get_db
from app.models import DailyCheckIn, PeriodEntry, User
from app.modules.cycle_tracking.engine import Period
from app.modules.insights import service
from app.schemas import CheckInOut

router = APIRouter(tags=["insights"])


@router.get("/insights")
def insights(days: int = 90, user: User = Depends(current_user), db: Session = Depends(get_db)):
    periods = [Period(p.start_date, p.end_date) for p in db.scalars(select(PeriodEntry).where(PeriodEntry.user_id == user.id))]
    rows = db.scalars(select(DailyCheckIn).where(DailyCheckIn.user_id == user.id)).all()
    checkins = [CheckInOut.model_validate(r).model_dump() for r in rows]
    return service.build(periods, checkins, user_today(user), max(14, min(days, 365)))
