import hmac
from datetime import timedelta

from fastapi import Cookie, Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import clock
from app.core.config import get_settings
from app.database.session import get_db
from app.models import AuthSession, ConsentRecord, User
from app.modules.authentication import service as auth

SESSION_COOKIE = "pq_session"
CSRF_COOKIE = "pq_csrf"
SAFE = {"GET", "HEAD", "OPTIONS"}
CONSENT_VERSION = "2026-11-v1"
PURPOSE_HEALTH = "health_data_processing"
PURPOSE_AI = "external_ai"
PURPOSES = {PURPOSE_HEALTH: True, PURPOSE_AI: False}  # purpose -> required


def current_session(request: Request, pq_session: str | None = Cookie(default=None),
                    x_csrf_token: str | None = Header(default=None), db: Session = Depends(get_db)) -> AuthSession:
    sess = auth.load_session(db, pq_session) if pq_session else None
    if not sess:
        raise HTTPException(401, "not signed in")
    if request.method not in SAFE and not hmac.compare_digest(x_csrf_token or "", sess.csrf_token):
        raise HTTPException(403, "csrf check failed")
    return sess


def current_user(sess: AuthSession = Depends(current_session), db: Session = Depends(get_db)) -> User:
    user = db.get(User, sess.user_id)
    if not user or not user.is_active:
        raise HTTPException(401, "not signed in")
    return user


def require_recent_auth(sess: AuthSession = Depends(current_session)) -> AuthSession:
    s = get_settings()
    if not sess.recent_auth_at or clock.now() - clock.aware(sess.recent_auth_at) > timedelta(minutes=s.reauth_minutes):
        raise HTTPException(403, "reauth_required")
    return sess


def latest_consents(db: Session, user_id) -> dict[str, ConsentRecord]:
    rows = db.scalars(select(ConsentRecord).where(ConsentRecord.user_id == user_id).order_by(ConsentRecord.created_at, ConsentRecord.id)).all()
    return {r.purpose: r for r in rows}  # later rows overwrite earlier ones


def has_consent(db: Session, user_id, purpose: str) -> bool:
    c = latest_consents(db, user_id).get(purpose)
    return bool(c and c.granted and c.version == CONSENT_VERSION)


def require_consent(user: User = Depends(current_user), db: Session = Depends(get_db)) -> User:
    """Writes of health data require current consent for health-data processing."""
    if not has_consent(db, user.id, PURPOSE_HEALTH):
        raise HTTPException(403, "consent_required")
    return user


def is_admin_user(user: User) -> bool:
    """Hassan is the admin account named by ADMIN_EMAIL. Empty means 'no admin configured'."""
    admin = get_settings().admin_email.strip().lower()
    return bool(admin) and user.email.strip().lower() == admin


def require_admin(user: User = Depends(current_user)) -> User:
    """Personal-note management. Non-admins get 404 so the surface is not discoverable."""
    if not is_admin_user(user):
        raise HTTPException(404, "not found")
    return user
