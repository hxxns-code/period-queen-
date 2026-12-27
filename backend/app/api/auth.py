from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import CONSENT_VERSION, CSRF_COOKIE, SESSION_COOKIE, current_session, current_user, latest_consents
from app.core import clock
from app.core.config import get_settings
from app.core.security import hash_password, verify_password
from app.database.session import get_db
from app.models import AuthSession, User
from app.modules.authentication import service as svc
from app.schemas import ChangePasswordIn, LoginIn, PasswordIn

router = APIRouter(prefix="/auth", tags=["auth"])
# Verifying against this keeps the response time for unknown emails similar to a wrong password.
_DUMMY = "$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHRzb21lc2FsdA$0000000000000000000000000000000000000000000"


def _set_cookies(response: Response, token: str, sess: AuthSession) -> None:
    s = get_settings()
    kw = dict(secure=s.is_production, samesite="strict" if s.is_production else "lax", path="/",
              max_age=s.session_absolute_days * 86400)
    response.set_cookie(SESSION_COOKIE, token, httponly=True, **kw)
    response.set_cookie(CSRF_COOKIE, sess.csrf_token, httponly=False, **kw)


def _clear_cookies(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db),
          old: str | None = None):
    ip = request.client.host if request.client else "unknown"  # uvicorn --proxy-headers sets this from a TRUSTED proxy only
    email = body.email.lower()
    wait = svc.throttle_retry_after(db, ip, email)
    if wait:
        raise HTTPException(429, "too many attempts. please wait before trying again.", headers={"Retry-After": str(wait)})
    user = db.scalar(select(User).where(User.email == email))
    ok = verify_password(body.password, user.password_hash if user else _DUMMY)
    if not (user and ok and user.is_active):
        svc.record_failure(db, ip, email)
        raise HTTPException(401, "email or password is incorrect")
    svc.clear_success(db, ip, email)
    cookie = request.cookies.get(SESSION_COOKIE)  # rotate: a login always issues a fresh session and kills any old one
    prev = svc.load_session(db, cookie) if cookie else None
    if prev:
        svc.revoke(db, prev)
    token, sess = svc.create_session(db, user, request.headers.get("user-agent"))
    _set_cookies(response, token, sess)
    return {"csrf_token": sess.csrf_token}


@router.post("/logout")
def logout(response: Response, sess: AuthSession = Depends(current_session), db: Session = Depends(get_db)):
    svc.revoke(db, sess)  # server-side revocation: the old token is dead even if replayed
    _clear_cookies(response)
    return {"ok": True}


@router.post("/logout-all")
def logout_all(response: Response, sess: AuthSession = Depends(current_session), db: Session = Depends(get_db)):
    n = svc.revoke_all(db, sess.user_id)
    _clear_cookies(response)
    return {"revoked": n}


@router.get("/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    from app.api.deps import PURPOSES, is_admin_user
    c = latest_consents(db, user.id)
    return {
        "email": user.email,
        "display_name": user.profile.display_name if user.profile else None,
        "onboarding_completed": bool(user.profile and user.profile.onboarding_completed_at),
        "consent_version": CONSENT_VERSION,
        "needs_consent": not (c.get("health_data_processing") and c["health_data_processing"].granted
                              and c["health_data_processing"].version == CONSENT_VERSION),
        "purposes": list(PURPOSES),
        "is_admin": is_admin_user(user),
    }


@router.post("/reauth")
def reauth(body: PasswordIn, request: Request, sess: AuthSession = Depends(current_session), db: Session = Depends(get_db)):
    ip = request.client.host if request.client else "unknown"
    user = db.get(User, sess.user_id)
    wait = svc.throttle_retry_after(db, ip, user.email)
    if wait:
        raise HTTPException(429, "too many attempts. please wait before trying again.", headers={"Retry-After": str(wait)})
    if not verify_password(body.password, user.password_hash):
        svc.record_failure(db, ip, user.email)
        raise HTTPException(401, "that password isn't right")
    sess.recent_auth_at = clock.now()
    db.commit()
    return {"ok": True, "valid_for_minutes": get_settings().reauth_minutes}


@router.post("/change-password")
def change_password(body: ChangePasswordIn, request: Request, response: Response,
                    sess: AuthSession = Depends(current_session), db: Session = Depends(get_db)):
    user = db.get(User, sess.user_id)
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(401, "your current password isn't right")
    if body.new_password == body.current_password:
        raise HTTPException(422, "choose a password you haven't used here before")
    user.password_hash = hash_password(body.new_password)
    db.commit()
    svc.revoke_all(db, user.id)  # every session, including this one, ends; a fresh one is issued below
    token, new = svc.create_session(db, user, request.headers.get("user-agent"))
    _set_cookies(response, token, new)
    return {"csrf_token": new.csrf_token}
