"""End-to-end proof of the Web Push implementation WITHOUT a real push service: a local server plays the push service, receives the
request our code sends, verifies the VAPID signature with our public key, and decrypts the payload with the subscription's private key
(exactly what a browser does). This does not prove that Apple/Google/Mozilla push services accept the request."""
import base64
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import http_ece
import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

from app.core.config import Settings
from app.models import PushSubscription
from app.modules.reminders.webpush import generate_keys, push_configured, send_push

b64d = lambda s: base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))  # noqa: E731
b64e = lambda b: base64.urlsafe_b64encode(b).decode().rstrip("=")  # noqa: E731


def run_server(status=201):
    box = {}

    class H(BaseHTTPRequestHandler):
        def do_POST(self):
            box["headers"] = dict(self.headers); box["body"] = self.rfile.read(int(self.headers["Content-Length"]))
            self.send_response(status); self.end_headers()
        def log_message(self, *a): pass

    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, box


def make_sub(endpoint):
    ua_priv = ec.generate_private_key(ec.SECP256R1())  # the "browser's" key pair
    pub = ua_priv.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    auth = b"0123456789abcdef"
    return ua_priv, PushSubscription(endpoint=endpoint, p256dh=b64e(pub), auth=b64e(auth), endpoint_hash="x", user_id=None), auth


def settings():
    priv, pub = generate_keys()
    return Settings(secret_key="x" * 40, vapid_private_key=priv, vapid_public_key=pub, vapid_subject="mailto:test@example.com"), pub


def test_push_is_encrypted_signed_and_decryptable_by_the_subscriber():
    srv, box = run_server()
    try:
        s, pub = settings()
        ua_priv, sub, auth = make_sub(f"http://127.0.0.1:{srv.server_port}/push/abc")
        assert push_configured(s)
        assert send_push(sub, {"title": "SYNTHETIC title", "body": "SYNTHETIC body", "tag": "t", "url": "/"}, s) == "ok"
    finally:
        srv.shutdown()
    body = box["body"]
    assert b"SYNTHETIC" not in body  # the push service only ever sees ciphertext
    plain = http_ece.decrypt(body, private_key=ua_priv, auth_secret=auth, version="aes128gcm")
    assert json.loads(plain) == {"title": "SYNTHETIC title", "body": "SYNTHETIC body", "tag": "t", "url": "/"}
    h = {k.lower(): v for k, v in box["headers"].items()}
    assert h["content-encoding"] == "aes128gcm" and h["ttl"] == "3600"
    scheme, _, token = h["authorization"].partition(" ")
    assert scheme.lower() == "vapid"
    fields = dict(p.strip().split("=", 1) for p in token.split(","))
    jwt_token, k = fields["t"], fields["k"]
    assert k == pub  # the browser-facing public key identifies our server
    pub_key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), b64d(k))
    claims = jwt.decode(jwt_token, pub_key, algorithms=["ES256"], audience=f"http://127.0.0.1:{srv.server_port}")
    assert claims["sub"] == "mailto:test@example.com" and claims["exp"] > claims.get("iat", 0)


def test_https_subject_without_trailing_slash_works():
    # Regression: VAPID_SUBJECT was set to "https://period-queen.pages.dev/" (trailing slash).
    # py-vapid's subject regex rejects the slash, so every send raised VapidException and
    # test pushes reported "nothing was delivered" even though the device was registered.
    srv, _ = run_server()
    try:
        priv, pub = generate_keys()
        s = Settings(secret_key="x" * 40, vapid_private_key=priv, vapid_public_key=pub,
                     vapid_subject="https://period-queen.pages.dev")
        _, sub, _ = make_sub(f"http://127.0.0.1:{srv.server_port}/push/https-subject")
        assert send_push(sub, {"title": "t"}, s) == "ok"
    finally:
        srv.shutdown()


def test_gone_endpoint_is_reported_so_the_subscription_can_be_removed():
    srv, _ = run_server(status=410)
    try:
        s, _ = settings(); _, sub, _ = make_sub(f"http://127.0.0.1:{srv.server_port}/x")
        assert send_push(sub, {"title": "t"}, s) == "gone"
    finally:
        srv.shutdown()


def test_server_error_is_a_retryable_error_and_unconfigured_never_sends():
    srv, _ = run_server(status=503)
    try:
        s, _ = settings(); _, sub, _ = make_sub(f"http://127.0.0.1:{srv.server_port}/x")
        assert send_push(sub, {"title": "t"}, s) == "error"
        assert send_push(sub, {"title": "t"}, Settings(secret_key="x" * 40)) == "error"
    finally:
        srv.shutdown()


def test_worker_path_end_to_end_due_reminder_arrives_decryptable(db):
    """dispatch_due -> send_push -> (local stand-in for the push service) -> decrypted by the subscriber."""
    import hashlib
    from datetime import datetime, timezone
    from zoneinfo import ZoneInfo

    from app.models import Reminder, User
    from app.modules.reminders.service import dispatch_due

    srv, box = run_server()
    try:
        s, _ = settings()
        ua_priv, sub, auth = make_sub(f"http://127.0.0.1:{srv.server_port}/push/e2e")
        u = db.query(User).first(); u.preferences.notification_detail = "detailed"
        sub.user_id, sub.endpoint_hash = u.id, hashlib.sha256(sub.endpoint.encode()).hexdigest()
        db.add(sub)
        db.add(Reminder(user_id=u.id, kind="custom", title="SYNTHETIC drink water", time_local="09:00", recurrence="daily", offset_days=0, enabled=True)); db.commit()
        now = datetime(2026, 11, 18, 10, 0, tzinfo=ZoneInfo("Europe/Berlin")).astimezone(timezone.utc)
        stats = dispatch_due(db, lambda sb, payload: send_push(sb, payload, s), now)
    finally:
        srv.shutdown()
    assert stats["sent"] == 1
    got = json.loads(http_ece.decrypt(box["body"], private_key=ua_priv, auth_secret=auth, version="aes128gcm"))
    assert got["title"] == "SYNTHETIC drink water" and got["url"] == "/" and got["tag"].startswith("pq-")
    assert db.query(Reminder).first().last_key == "2026-11-18"
