"""Web Push delivery (RFC 8030 / 8291 payload encryption / 8292 VAPID) through pywebpush."""
import base64
import logging

from py_vapid import Vapid
from pywebpush import WebPushException, webpush

from app.core.config import Settings, get_settings
from app.models import PushSubscription

log = logging.getLogger("periodqueen.push")


def push_configured(s: Settings) -> bool:
    return bool(s.vapid_private_key and s.vapid_public_key and s.vapid_subject)


def _vapid(s: Settings) -> Vapid:
    return Vapid.from_raw(s.vapid_private_key.encode())


def send_push(sub: PushSubscription, payload: dict, settings: Settings | None = None, timeout: float = 10) -> str:
    import json
    s = settings or get_settings()
    if not push_configured(s):
        return "error"
    info = {"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}}
    try:
        webpush(info, data=json.dumps(payload), vapid_private_key=_vapid(s), vapid_claims={"sub": s.vapid_subject}, ttl=3600, timeout=timeout)
        return "ok"
    except WebPushException as e:
        code = getattr(getattr(e, "response", None), "status_code", None)
        log.warning("push failed (status %s)", code)  # never log the endpoint, keys or payload
        return "gone" if code in (404, 410) else "error"
    except Exception as e:  # noqa: BLE001
        log.warning("push error: %s", type(e).__name__)
        return "error"


def generate_keys() -> tuple[str, str]:
    """(private raw base64url, public uncompressed base64url) for VAPID_PRIVATE_KEY / VAPID_PUBLIC_KEY."""
    from cryptography.hazmat.primitives import serialization
    v = Vapid(); v.generate_keys()
    priv_num = v.private_key.private_numbers().private_value.to_bytes(32, "big")
    pub = v.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    b64 = lambda b: base64.urlsafe_b64encode(b).decode().rstrip("=")  # noqa: E731
    return b64(priv_num), b64(pub)
