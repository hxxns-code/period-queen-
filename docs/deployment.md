# Deployment (private PWA) — nothing here has been deployed or tested on a real server
1. EU VPS (or home server) with an **encrypted disk**; PostgreSQL bound to localhost.
2. `npm ci && npm run build` in `frontend/`; serve `dist/` over HTTPS (see `deploy/Caddyfile.example`, which also sets the headers a `<meta>` CSP can't).
3. Proxy `/api` to `uvicorn app.main:app --host 127.0.0.1 --port 8000 --proxy-headers --forwarded-allow-ips=127.0.0.1` under a service manager. **Without those flags every visitor looks like 127.0.0.1 and throttling breaks.**
4. `backend/.env`: `ENVIRONMENT=production`, strong `SECRET_KEY`, `NOTES_ENCRYPTION_KEY`, `BACKUP_KEY`, `CORS_ORIGINS=https://your.domain`. Run `python -m app.tools.check_env`.
5. `alembic upgrade head`, then `python -m app.cli create-user`.
6. Schedule `python -m app.tools.backup backup` daily and `python -m app.cli purge`; copy backups off the server; test a restore.
iPhone install: Safari → Share → Add to Home Screen → *Open as Web App* if shown → Add. Not tested on a real iPhone. iOS can evict PWA storage and restricts background features; the app keeps no health data on the device.
