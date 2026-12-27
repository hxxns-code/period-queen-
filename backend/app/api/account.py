from fastapi import APIRouter, Depends, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.auth import _clear_cookies
from app.api.deps import CONSENT_VERSION, current_user, require_recent_auth
from app.core import clock
from app.database.session import get_db
from app.models import (AuthSession, ConsentRecord, Conversation, Message, PersonalNoteView, PushSubscription, Reminder, DailyCheckIn, HealthProfile, LoginAttempt, PeriodEntry, RoutineCompletion,
                        RoutineItem, User)
from app.schemas import (CheckInOut, DeleteAccountIn, HealthProfileIn, PeriodOut, PreferencesOut, ProfileOut)

router = APIRouter(prefix="/account", tags=["account"])

BACKUP_NOTICE = ("your data has been deleted from the live database. encrypted backups are not edited: copies that "
                 "already exist remain until they expire under the backup retention schedule (see docs/privacy-and-security.md).")


@router.get("/export", dependencies=[Depends(require_recent_auth)])
def export_data(user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = lambda m: db.scalars(select(m).where(m.user_id == user.id)).all()  # noqa: E731
    hp = db.scalar(select(HealthProfile).where(HealthProfile.user_id == user.id))
    return {
        "about": "Everything Period Queen stores about you, in plain text. Free-text fields are decrypted for this export.",
        "exported_at": clock.now().isoformat(), "consent_version": CONSENT_VERSION,
        "account": {"email": user.email, "created_at": user.created_at.isoformat()},
        "profile": ProfileOut.model_validate(user.profile).model_dump(),
        "preferences": PreferencesOut.model_validate(user.preferences).model_dump(),
        "health_profile": HealthProfileIn.model_validate(hp).model_dump() if hp else None,
        "periods": [PeriodOut.model_validate(p).model_dump(mode="json") for p in q(PeriodEntry)],
        "checkins": [CheckInOut.model_validate(c).model_dump(mode="json") for c in q(DailyCheckIn)],
        "routine_items": [{"id": str(r.id), "kind": r.kind, "name": r.name, "note": r.note} for r in q(RoutineItem)],
        "routine_completions": [{"item_id": str(r.item_id), "day": r.day.isoformat()} for r in q(RoutineCompletion)],
        "reminders": [{"kind": r.kind, "title": r.title, "body": r.body, "time_local": r.time_local, "recurrence": r.recurrence, "weekdays": r.weekdays, "once_date": r.once_date.isoformat() if r.once_date else None, "offset_days": r.offset_days, "enabled": r.enabled} for r in q(Reminder)],
        "push_subscriptions": [{"created_at": s.created_at.isoformat(), "user_agent": s.user_agent} for s in q(PushSubscription)],
        "conversations": [{"title": c.title, "messages": [{"role": m.role, "content": m.content, "at": m.created_at.isoformat()} for m in db.scalars(select(Message).where(Message.conversation_id == c.id).order_by(Message.created_at, Message.id))]} for c in q(Conversation)],
        "consent_history": [{"purpose": c.purpose, "granted": c.granted, "version": c.version, "at": c.created_at.isoformat()} for c in q(ConsentRecord)],
        "sessions": [{"created_at": s.created_at.isoformat(), "revoked": s.revoked_at is not None, "user_agent": s.user_agent} for s in q(AuthSession)],
    }


@router.post("/delete", dependencies=[Depends(require_recent_auth)])
def delete_account(body: DeleteAccountIn, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Explicitly deletes every user-owned table (not relying only on cascades), then the user."""
    for model in (PushSubscription, Reminder, Message, Conversation, PersonalNoteView, RoutineCompletion, RoutineItem, DailyCheckIn, PeriodEntry, HealthProfile, ConsentRecord, AuthSession):
        db.execute(delete(model).where(model.user_id == user.id))
    db.delete(user)
    db.commit()
    _clear_cookies(response)
    return {"deleted": True, "backup_notice": BACKUP_NOTICE}
