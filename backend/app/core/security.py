import secrets
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from app.core.config import get_settings

_ph = PasswordHasher()  # Argon2id by default
_ALGO = "HS256"


def hash_password(pw: str) -> str:
    return _ph.hash(pw)


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return _ph.verify(hashed, pw)
    except (VerifyMismatchError, InvalidHashError):
        return False


def make_session_token(user_id: str, csrf: str) -> str:
    s = get_settings()
    exp = datetime.now(timezone.utc) + timedelta(days=s.session_absolute_days)
    return jwt.encode({"sub": user_id, "csrf": csrf, "exp": exp}, s.secret_key, algorithm=_ALGO)


def read_session_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, get_settings().secret_key, algorithms=[_ALGO])
    except jwt.PyJWTError:
        return None


def new_csrf() -> str:
    return secrets.token_urlsafe(32)
