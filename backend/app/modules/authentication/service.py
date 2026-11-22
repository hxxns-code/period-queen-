"""Server-side sessions, password checks, and DB-backed login throttling."""
import hashlib
import hmac
import secrets
from datetime import timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core import clock
from app.core.config import get_settings
from app.models import AuthSession, LoginAttempt, User


def _hmac(value: str) -> str:
    return hmac.new(get_settings().secret_key.encode(), value.encode(), hashlib.sha256).hexdigest()


# ---------------- sessions ----------------
def create_session(db: Session, user: User, user_agent: str | None) -> tuple[str, AuthSession]:
    s = get_settings()
    token = secrets.token_urlsafe(32)
    now = clock.now()
    sess = AuthSession(user_id=user.id, token_hash=_hmac(token), csrf_token=secrets.token_urlsafe(32), created_at=now,
                       last_seen_at=now, recent_auth_at=now, expires_at=now + timedelta(days=s.session_absolute_days),
                       user_agent=(user_agent or "")[:200] or None)
    db.add(sess)
    purge_sessions(db)
    db.commit()
    return token, sess


def load_session(db: Session, token: str) -> AuthSession | None:
    s = get_settings()
    sess = db.scalar(select(AuthSession).where(AuthSession.token_hash == _hmac(token)))
    now = clock.now()
    if not sess or sess.revoked_at is not None:
        return None
    if clock.aware(sess.expires_at) <= now or now - clock.aware(sess.last_seen_at) > timedelta(days=s.session_idle_days):
        return None
    if now - clock.aware(sess.last_seen_at) > timedelta(minutes=5):  # avoid a write on every request
        sess.last_seen_at = now
        db.commit()
    return sess


def revoke(db: Session, sess: AuthSession) -> None:
    sess.revoked_at = clock.now()
    db.commit()


def revoke_all(db: Session, user_id, except_id=None) -> int:
    q = select(AuthSession).where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
    n = 0
    for sess in db.scalars(q):
        if sess.id != except_id:
            sess.revoked_at = clock.now(); n += 1
    db.commit()
    return n


def purge_sessions(db: Session) -> None:
    """Delete sessions that expired or were revoked more than 7 days ago."""
    cutoff = clock.now() - timedelta(days=7)
    db.execute(delete(AuthSession).where((AuthSession.expires_at < cutoff) | (AuthSession.revoked_at < cutoff)).execution_options(synchronize_session=False))


# ---------------- throttling ----------------
# (scope, max failures, window seconds). Per-IP+email stops guessing from one place without letting a stranger
# lock Eman out from their own IP; per-IP stops spraying many emails; per-email is a high global ceiling.
LIMITS = (("ip_email", 5, 900), ("ip", 20, 900), ("email", 40, 3600))
MAX_ROWS = 20_000  # hard ceiling so the table can never grow without bound


def _keys(ip: str, email: str) -> dict[str, str]:
    e = email.strip().lower()
    return {"ip_email": _hmac(f"{ip}|{e}"), "ip": _hmac(ip), "email": _hmac(e)}


def throttle_retry_after(db: Session, ip: str, email: str) -> int | None:
    now = clock.now()
    worst = 0
    for scope, limit, window in LIMITS:
        key = _keys(ip, email)[scope]
        times = sorted(clock.aware(t) for t in db.scalars(
            select(LoginAttempt.at).where(LoginAttempt.scope == scope, LoginAttempt.key == key,
                                          LoginAttempt.at > now - timedelta(seconds=window))))
        if len(times) >= limit:
            frees_at = times[-limit] + timedelta(seconds=window)
            worst = max(worst, max(1, int((frees_at - now).total_seconds()) + 1))
    return worst or None


def record_failure(db: Session, ip: str, email: str) -> None:
    for scope, key in _keys(ip, email).items():
        db.add(LoginAttempt(scope=scope, key=key))
    purge_attempts(db)
    db.commit()


def clear_success(db: Session, ip: str, email: str) -> None:
    k = _keys(ip, email)["ip_email"]
    db.execute(delete(LoginAttempt).where(LoginAttempt.scope == "ip_email", LoginAttempt.key == k))
    db.commit()


def purge_attempts(db: Session) -> None:
    db.execute(delete(LoginAttempt).where(LoginAttempt.at < clock.now() - timedelta(hours=2)).execution_options(synchronize_session=False))
    total = db.scalar(select(func.count()).select_from(LoginAttempt)) or 0
    if total > MAX_ROWS:
        oldest = db.scalars(select(LoginAttempt.id).order_by(LoginAttempt.id).limit(total - MAX_ROWS + 1000)).all()
        db.execute(delete(LoginAttempt).where(LoginAttempt.id.in_(oldest)))
