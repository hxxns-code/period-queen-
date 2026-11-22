# Period Queen

A private, single-user menstrual health and wellbeing app, installable as a PWA on iPhone. FastAPI + PostgreSQL backend, React + TypeScript + Vite + Tailwind + Framer Motion frontend.

**Status:** a tested foundation, not production-ready. See `BUILD_REPORT.md` for exactly what was and wasn't verified (PostgreSQL, Windows scripts and a real iPhone have **not** been tested). The AI companion works only after you configure a provider (`docs/ai-companion.md`; never tested against a real provider). Server push notifications need VAPID keys and the reminder worker (`docs/notifications.md`; never tested through a real push service). Daily verses come from a mechanically cross-checked dataset, not scholar-reviewed (`docs/quran-dataset.md`).

## What's inside
Home (with a daily verse from a cross-checked dataset), Cycle, Insights, Companion (a working chat once you configure an AI provider), Glow (routines, skin profile, journal), My Space (profile, theme, consent, security, export, delete), and a guided onboarding with consent. Estimates are ranges with confidence labels and are never presented as medical advice, ovulation confirmation or contraception.

## Folder structure
```
backend/    app/{api,core,database,models,schemas,modules,tools,data}, migrations/, tests/
frontend/   public/ (manifest, sw.js, icons), src/{app,components,features,hooks,services,styles,types,__tests__}, scripts/
docs/       architecture, database-schema, privacy-and-security, api-reference, deployment, product-roadmap
deploy/     Caddyfile.example
.github/    workflows/ci.yml
```

## Prerequisites
Python 3.11+ (with "Add to PATH"), Node.js 20+, Git, PostgreSQL 15+.

## Install on Windows (PowerShell)
1. In the project folder: `powershell -ExecutionPolicy Bypass -File .\setup.ps1` (creates the virtual environment, installs packages, writes `backend\.env` with fresh random keys; asks for the database password you will use in step 2).
   **Copy `NOTES_ENCRYPTION_KEY` and `BACKUP_KEY` from `backend\.env` into a password manager now.** Lose the first and encrypted notes can't be recovered.
2. Create the database (open "SQL Shell (psql)" from the Start menu, or add PostgreSQL's `bin` folder to PATH):
```
CREATE USER periodqueen WITH PASSWORD 'the-same-password';
CREATE DATABASE periodqueen OWNER periodqueen;
```
3. Migrate and create the single account:
```
cd backend
.\.venv\Scripts\alembic upgrade head
.\.venv\Scripts\python -m app.cli create-user you@example.com "Eman"
```
4. (Optional) for reminders as push notifications, also run `.\start-worker.ps1` after generating VAPID keys (docs/notifications.md).
5. Run, in two windows: `powershell -ExecutionPolicy Bypass -File .\start-backend.ps1` and `powershell -ExecutionPolicy Bypass -File .\start-frontend.ps1`, then open http://localhost:5173. `start-backend.ps1` checks your `.env` first.

Forgot the password? `.\.venv\Scripts\python -m app.cli reset-password you@example.com` (revokes all sessions).

## Tests and checks
```
cd backend;  .\.venv\Scripts\python -m pytest -q
cd frontend; npx tsc --noEmit; npm test; npm run build; node scripts/check-pwa.mjs; node scripts/check-contrast.mjs
```
Backend tests run on SQLite for speed; CI also runs the migrations against PostgreSQL.

## Environment
See `backend/.env.example`. `SECRET_KEY` is required; `NOTES_ENCRYPTION_KEY` is required in production. `AI_*` are unused.

## Limitations
Predictions are simple statistics and often wrong for irregular cycles. Free-text fields are encrypted but the key lives on the same server (see `docs/privacy-and-security.md`). No 2FA. Offline, the app opens but shows "can't reach your space"; it never stores health data on the device.

## Private PWA deployment
Same HTTPS origin for frontend and API; see `docs/deployment.md` and `deploy/Caddyfile.example`. On iPhone: Safari → Share → Add to Home Screen. A PWA is not an App Store app and iOS limits PWAs.
