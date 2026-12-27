from fastapi import APIRouter

from app.api import account, auth, checkins, companion, consent, glow, insights, misc, notes, periods, profile, reminders

router = APIRouter(prefix="/api")
for r in (misc.router, auth.router, consent.router, profile.router, periods.router, checkins.router,
          insights.router, glow.router, companion.router, reminders.router, notes.router, account.router):
    router.include_router(r)
