# Period Queen

A private, single-user menstrual health and wellness app, delivered as an installable PWA. This is the **first-build foundation**: cycle tracking, check-ins, secure login, theming and PWA shell work. The AI companion, memory, advanced analytics, Glow and Quran verses are **not built** (see BUILD_REPORT.md).

## Stack
React + TypeScript + Vite + Tailwind + Framer Motion + React Router · FastAPI + Pydantic + SQLAlchemy + Alembic · PostgreSQL · Argon2id.

## Folder structure
```
backend/   app/{api,core,database,models,schemas,modules,data}, migrations/, tests/
frontend/  public/ (manifest, sw.js, icons), src/{app,components,features,hooks,services,styles,types}
docs/      architecture, database-schema, privacy-and-security, api-reference, deployment, product-roadmap
```
Deviation: SQLAlchemy models live in one file (`app/models/__init__.py`) and API routes in `app/api/routes.py` because the first scope is small. Split per module as it grows.

## Prerequisites
Python 3.11+, Node.js 20+, Git, PostgreSQL 15+ (Windows installer from postgresql.org).

## Install (PowerShell)
1. `Set-ExecutionPolicy -Scope Process Bypass` (this window only), then `.\setup.ps1`
2. Create the database (use `psql` from the PostgreSQL install, as the `postgres` user):
```
psql -U postgres
CREATE USER periodqueen WITH PASSWORD 'choose-a-strong-password';
CREATE DATABASE periodqueen OWNER periodqueen;
\q
```
   Use that same password when `setup.ps1` asks (it writes `backend\.env`, which is git-ignored).
3. Migrate and create the one account:
```
cd backend
.\.venv\Scripts\alembic upgrade head
.\.venv\Scripts\python -m app.cli create-user you@example.com "Eman"
```
(password min. 12 characters; there is no public registration endpoint)

## Run
Two PowerShell windows: `.\start-backend.ps1` and `.\start-frontend.ps1`, then open http://localhost:5173.

## Tests
```
cd backend;  .\.venv\Scripts\python -m pytest
cd frontend; npm test; npm run build
```
Backend tests run on SQLite for speed; run `alembic upgrade head` against PostgreSQL yourself to confirm the migration there.

## Environment
See `backend/.env.example`. `SECRET_KEY` is required (32+ chars). `AI_PROVIDER`/`AI_API_KEY` are unused in this build.

## Current limitations
- Predictions are simple averages and often wrong for irregular cycles. Phase is a heuristic used for theming only.
- Service worker caches only static assets; the app needs a connection to show data.
- Fonts are system fallbacks (no external font requests, for privacy).
- Not reviewed by a security professional or a lawyer. See docs/privacy-and-security.md.

## Private PWA deployment
Serve frontend and API from the **same HTTPS origin** (reverse proxy `/api` to uvicorn), set `ENVIRONMENT=production`, then on iPhone: open the URL in Safari → Share → Add to Home Screen → enable *Open as Web App* if shown → Add. This is a web app, not an App Store app, and iOS limits PWAs (e.g. storage eviction, limited background features). See docs/deployment.md.
