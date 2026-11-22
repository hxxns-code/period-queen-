from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError, SQLAlchemyError

from app.api.routes import router
from app.core.config import get_settings


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(title="Period Queen API", docs_url=None if s.is_production else "/docs", redoc_url=None, openapi_url=None if s.is_production else "/openapi.json")
    app.add_middleware(CORSMiddleware, allow_origins=s.cors_list, allow_credentials=True,
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Content-Type", "X-CSRF-Token"])

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        r = await call_next(request)
        r.headers["X-Content-Type-Options"] = "nosniff"
        r.headers["X-Frame-Options"] = "DENY"
        r.headers["Referrer-Policy"] = "no-referrer"
        r.headers["Content-Security-Policy"] = "default-src 'none'; base-uri 'none'; frame-ancestors 'none'"
        r.headers["Cache-Control"] = "no-store"  # keep health data out of any cache
        if s.is_production:
            r.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return r

    @app.exception_handler(OperationalError)
    async def db_down(_: Request, __: OperationalError):
        return JSONResponse({"detail": "the database is unavailable right now"}, status_code=503)

    @app.exception_handler(SQLAlchemyError)
    async def db_err(_: Request, __: SQLAlchemyError):
        return JSONResponse({"detail": "something went wrong saving your data"}, status_code=500)

    app.include_router(router)
    return app


app = create_app() if __name__ != "__main__" else None
