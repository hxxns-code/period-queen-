import hashlib
import uuid
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.api.deps import current_user, require_consent
from app.core import clock
from app.core.config import get_settings
from app.database.session import get_db
from app.models import PushSubscription, Reminder, User
from app.modules.reminders import service
from app.modules.reminders.webpush import push_configured, send_push
from app.schemas import AckIn, PushSubscribeIn, PushUnsubscribeIn, ReminderIn, ReminderPatch

router = APIRouter(tags=["notifications"])
MAX_REMINDERS, MAX_SUBS = 30, 5


def get_sender():  # replaceable in tests
    return send_push


def _out(r: Reminder, ctx: service.Ctx) -> dict:
    return {"id": str(r.id), "kind": r.kind, "title": r.title, "body": r.body, "time_local": r.time_local, "recurrence": r.recurrence,
            "weekdays": [int(x) for x in r.weekdays.split(",")] if r.weekdays else [], "once_date": r.once_date.isoformat() if r.once_date else None,
            "offset_days": r.offset_days, "enabled": r.enabled, "next": service.next_occurrence(r, ctx),
            "last_sent_at": r.last_sent_at.isoformat() if r.last_sent_at else None}


def _own(db: Session, user: User, rid: str) -> Reminder:
    try:
        r = db.get(Reminder, uuid.UUID(rid))
    except ValueError:
        r = None
    if not r or r.user_id != user.id:
        raise HTTPException(404, "not found")
    return r


# ---------------- reminders ----------------
@router.get("/reminders")
def list_reminders(user: User = Depends(current_user), db: Session = Depends(get_db)):
    ctx = service.build_ctx(db, user, clock.now())
    rows = db.scalars(select(Reminder).where(Reminder.user_id == user.id).order_by(Reminder.created_at)).all()
    return {"timezone": user.preferences.timezone, "reminders": [_out(r, ctx) for r in rows]}


@router.post("/reminders", status_code=201)
def create_reminder(body: ReminderIn, user: User = Depends(require_consent), db: Session = Depends(get_db)):
    if (db.scalar(select(func.count()).select_from(Reminder).where(Reminder.user_id == user.id)) or 0) >= MAX_REMINDERS:
        raise HTTPException(422, f"you can keep up to {MAX_REMINDERS} reminders")
    ctx = service.build_ctx(db, user, clock.now())
    if body.kind == "custom" and body.recurrence == "once" and body.once_date < ctx.today:
        raise HTTPException(422, "that date is in the past")
    r = Reminder(user_id=user.id, kind=body.kind, title=(body.title or "").strip() or None, body=(body.body or "").strip() or None, time_local=body.time_local,
                 recurrence=body.recurrence, weekdays=",".join(map(str, sorted(body.weekdays))) if body.weekdays else None, once_date=body.once_date,
                 offset_days=body.offset_days if body.offset_days is not None else 0, enabled=body.enabled)
    db.add(r); db.commit()
    return _out(r, ctx)


@router.patch("/reminders/{rid}")
def edit_reminder(rid: str, body: ReminderPatch, user: User = Depends(require_consent), db: Session = Depends(get_db)):
    r = _own(db, user, rid)
    for f in body.model_fields_set:
        v = getattr(body, f)
        if f == "weekdays":
            if v is not None and (any(d < 0 or d > 6 for d in v) or not v and r.recurrence == "weekly"):
                raise HTTPException(422, "choose weekdays between Monday and Sunday")
            r.weekdays = ",".join(map(str, sorted(set(v)))) if v else None
        elif f in ("title", "body"):
            if f == "title" and r.kind == "custom" and not (v and v.strip()):
                raise HTTPException(422, "give your reminder a title")
            setattr(r, f, (v or "").strip() or None)
        elif f in ("time_local", "once_date", "offset_days") and v is None:
            continue
        else:
            setattr(r, f, v)
        if f in ("time_local", "once_date", "offset_days"):
            r.last_key = None  # a changed schedule may fire again
    if body.enabled is True and r.kind == "custom" and r.recurrence == "once":
        r.last_key = None
    db.commit()
    return _out(r, service.build_ctx(db, user, clock.now()))


@router.delete("/reminders/{rid}", status_code=204)
def delete_reminder(rid: str, user: User = Depends(require_consent), db: Session = Depends(get_db)):
    db.delete(_own(db, user, rid)); db.commit()


# ---------------- local (open-app) delivery ----------------
@router.get("/reminders-pending")
def pending(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Reminders that are due now and not yet delivered. Used ONLY by the open app to show on-device notifications."""
    now = clock.now()
    ctx = service.build_ctx(db, user, now)
    out = []
    for r in db.scalars(select(Reminder).where(Reminder.user_id == user.id, Reminder.enabled.is_(True))):
        d = service.due(r, ctx)
        if d:
            p = service.payload_for(d, r, user)
            out.append({"id": str(r.id), "key": d.key, "title": p["title"], "body": p["body"], "tag": p["tag"]})
    return out


@router.post("/reminders/{rid}/ack")
def ack(rid: str, body: AckIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    r = _own(db, user, rid)
    service.mark_fired(r, body.key, clock.now())
    db.commit()
    return {"ok": True}


# ---------------- push subscriptions ----------------
def _hash(endpoint: str) -> str:
    return hashlib.sha256(endpoint.encode()).hexdigest()


@router.get("/notifications/status")
def status(user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_settings()
    n = db.scalar(select(func.count()).select_from(PushSubscription).where(PushSubscription.user_id == user.id)) or 0
    ok = push_configured(s)
    return {"push_available": ok, "public_key": s.vapid_public_key if ok else None, "subscriptions": n, "detail": user.preferences.notification_detail,
            "setup_hint": None if ok else "server push isn't set up (VAPID keys missing). reminders only appear while the app is open."}


@router.post("/notifications/subscribe", status_code=201)
def subscribe(body: PushSubscribeIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_settings()
    u = urlparse(body.endpoint)
    if u.scheme != "https" and not (not s.is_production and u.scheme == "http" and u.hostname in ("localhost", "127.0.0.1")):
        raise HTTPException(422, "that doesn't look like a valid push endpoint")
    h = _hash(body.endpoint)
    sub = db.scalar(select(PushSubscription).where(PushSubscription.endpoint_hash == h))
    if sub and sub.user_id != user.id:
        raise HTTPException(409, "this device is registered to another account")
    if not sub:
        if (db.scalar(select(func.count()).select_from(PushSubscription).where(PushSubscription.user_id == user.id)) or 0) >= MAX_SUBS:
            raise HTTPException(422, f"you can register up to {MAX_SUBS} devices. remove one first.")
        sub = PushSubscription(user_id=user.id, endpoint_hash=h, endpoint=body.endpoint, p256dh=body.keys["p256dh"], auth=body.keys["auth"])
        db.add(sub)
    else:
        sub.p256dh, sub.auth, sub.failure_count = body.keys["p256dh"], body.keys["auth"], 0
    sub.user_agent = (body.user_agent or "")[:200] or None
    db.commit()
    return {"ok": True}


@router.post("/notifications/unsubscribe")
def unsubscribe(body: PushUnsubscribeIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.execute(delete(PushSubscription).where(PushSubscription.endpoint_hash == _hash(body.endpoint), PushSubscription.user_id == user.id))
    db.commit()
    return {"ok": True}


@router.post("/notifications/test")
def test_push(user: User = Depends(current_user), db: Session = Depends(get_db), sender=Depends(get_sender)):
    """Sends a real push to this user's registered devices and reports what happened."""
    if not push_configured(get_settings()):
        raise HTTPException(503, "push_not_configured")
    subs = db.scalars(select(PushSubscription).where(PushSubscription.user_id == user.id)).all()
    if not subs:
        raise HTTPException(409, "no_subscription")
    detailed = user.preferences.notification_detail == "detailed"
    payload = {"title": "test notification" if detailed else service.GENERIC_TITLE, "body": "if you can read this, notifications work on this device." if detailed else service.GENERIC_BODY, "tag": "pq-test", "url": "/"}
    res = {"delivered": 0, "failed": 0, "removed": 0}
    for s in list(subs):
        r = sender(s, payload)
        if r == "ok":
            res["delivered"] += 1; s.last_success_at = clock.now(); s.failure_count = 0
        elif r == "gone":
            db.delete(s); res["removed"] += 1
        else:
            res["failed"] += 1; s.failure_count += 1
    db.commit()
    return res
