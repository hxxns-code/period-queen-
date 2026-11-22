from datetime import date

from fastapi import APIRouter, Depends

from app.api.deps import current_user
from app.core.tz import user_today
from app.models import User
from app.modules.quran.service import verse_for_day

router = APIRouter(tags=["misc"])


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/quran/daily")
def quran_daily(user: User = Depends(current_user)):
    v = verse_for_day(user_today(user))
    return {"verse": v, "available": v is not None}
