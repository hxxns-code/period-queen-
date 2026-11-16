import uuid

from fastapi import Cookie, Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.security import read_session_token
from app.database.session import get_db
from app.models import User

SESSION_COOKIE = "pq_session"
CSRF_COOKIE = "pq_csrf"
SAFE = {"GET", "HEAD", "OPTIONS"}


def current_user(
    request: Request,
    pq_session: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    data = read_session_token(pq_session) if pq_session else None
    if not data:
        raise HTTPException(401, "not signed in")
    if request.method not in SAFE and x_csrf_token != data.get("csrf"):
        raise HTTPException(403, "csrf check failed")
    user = db.get(User, uuid.UUID(data["sub"]))
    if not user or not user.is_active:
        raise HTTPException(401, "not signed in")
    return user
