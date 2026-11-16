# Deployment (private PWA)
1. VPS in the EU (or home server) with disk encryption; PostgreSQL bound to localhost only.
2. `npm run build` in `frontend/`; serve `dist/` with Caddy or nginx on HTTPS.
3. Reverse proxy `/api` to `uvicorn app.main:app --host 127.0.0.1 --port 8000` (run under a service manager).
4. `.env`: `ENVIRONMENT=production`, strong `SECRET_KEY`, `CORS_ORIGINS=https://your.domain`.
5. Add CSP and HSTS at the proxy; keep frontend and API on one origin so SameSite=Strict cookies work.
6. `alembic upgrade head`, then `python -m app.cli create-user`.
iPhone install: Safari → Share → Add to Home Screen → *Open as Web App* if shown → Add. Not tested on a real iPhone in this build.
