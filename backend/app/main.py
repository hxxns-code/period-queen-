import asyncio
import hmac
import ipaddress
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError, SQLAlchemyError

from app.api.routes import router
from app.core.config import get_settings
from app.core.crypto import EncryptionError

log = logging.getLogger("periodqueen")


def _dispatch_once() -> None:
    from sqlalchemy.orm import Session

    from app.database.session import get_engine
    from app.modules.reminders.service import dispatch_due
    from app.modules.reminders.webpush import send_push

    with Session(get_engine()) as db:
        dispatch_due(db, send_push)


async def _reminder_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(_dispatch_once)
        except Exception as e:  # noqa: BLE001 - counts/types only, never content
            log.warning("in-process reminder tick failed: %s", type(e).__name__)
        await asyncio.sleep(30)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    s = get_settings()
    task = None
    if s.inprocess_reminder_worker:
        from app.modules.reminders.webpush import push_configured

        if push_configured(s):
            task = asyncio.create_task(_reminder_loop())
            log.warning("in-process reminder worker started")
        else:
            log.warning("INPROCESS_REMINDER_WORKER is on but VAPID keys are missing; push disabled")
    yield
    if task:
        task.cancel()


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(title="Period Queen API", docs_url=None if s.is_production else "/docs", redoc_url=None,
                  openapi_url=None if s.is_production else "/openapi.json", lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=s.cors_list, allow_credentials=True,
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Content-Type", "X-CSRF-Token", "X-Time-Zone"])

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        if s.is_production and request.url.path.startswith("/api") and request.url.path != "/api/health":
            supplied = request.headers.get("x-pq-proxy-secret", "")
            if not hmac.compare_digest(supplied, s.api_proxy_secret):
                return JSONResponse({"detail": "not found"}, status_code=404)
            client_ip = request.headers.get("x-forwarded-for", "").split(",", 1)[0].strip()
            try:
                trusted_ip = ipaddress.ip_address(client_ip).compressed
            except ValueError:
                return JSONResponse({"detail": "invalid proxy request"}, status_code=400)
            peer = request.client
            request.scope["client"] = (trusted_ip, peer.port if peer else 0)

        r = await call_next(request)
        r.headers["X-Content-Type-Options"] = "nosniff"
        r.headers["X-Frame-Options"] = "DENY"
        r.headers["Referrer-Policy"] = "no-referrer"
        r.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        r.headers["Cache-Control"] = "no-store"
        if not request.url.path.startswith(("/docs", "/openapi")):
            r.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        if s.is_production:
            r.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return r

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, exc: RequestValidationError):
        # Never echo submitted values back: they can be health notes.
        errs = [{"loc": [str(x) for x in e.get("loc", [])], "msg": str(e.get("msg", "invalid")).removeprefix("Value error, ")} for e in exc.errors()]
        return JSONResponse({"detail": errs}, status_code=422)

    @app.exception_handler(OperationalError)
    async def db_down(_: Request, __: OperationalError):
        return JSONResponse({"detail": "the database is unavailable right now"}, status_code=503)

    @app.exception_handler(SQLAlchemyError)
    async def db_err(_: Request, exc: SQLAlchemyError):
        log.error("database error: %s", type(exc).__name__)  # class name only; never statement parameters
        return JSONResponse({"detail": "something went wrong saving your data"}, status_code=500)

    @app.exception_handler(EncryptionError)
    async def enc_err(_: Request, exc: EncryptionError):
        log.error("encryption error")
        return JSONResponse({"detail": "stored data can't be read with the current encryption key"}, status_code=500)

    @app.exception_handler(Exception)
    async def unhandled(_: Request, exc: Exception):
        log.error("unhandled error: %s", type(exc).__name__)
        return JSONResponse({"detail": "something went wrong"}, status_code=500)

    app.include_router(router)
    return app


app = create_app() if __name__ != "__main__" else None
