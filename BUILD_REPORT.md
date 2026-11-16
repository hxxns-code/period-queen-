# BUILD_REPORT — Period Queen initial build

## Implemented and working (verified where noted)
- FastAPI backend: single-user auth (Argon2id, HttpOnly session cookie, CSRF header, login rate limit), no registration endpoint, CLI to create the one account.
- Cycle tracking: create/edit/delete periods (flow, pain, notes), cycle summary (average, std dev, range, average bleeding, next-period **estimate**, estimated phase), robust validation, unique/CHECK constraints.
- Daily check-in (every field skippable, upsert per day), profile, theme preferences, data export, account deletion.
- Alembic migration 0001; 503 handling when the database is down; security headers; `no-store` on API.
- React/TS/Vite/Tailwind frontend: login, six-tab bottom navigation, Home (cycle overview, calendar, log period, quick check-in, verse card), Cycle (calendar, stats, history with edit/delete), Insights (real cycle-length chart, check-in averages with minimum-data threshold), My Space (profile, theme override, export, delete, sign out).
- PWA: manifest, service worker (static assets + offline page only, never `/api`), generated icons, iOS meta tags, safe-area handling, reduced-motion respected, original golden-braid SVG divider.
- Docs, `.env.example`, `.gitignore`, `setup.ps1`, `start-backend.ps1`, `start-frontend.ps1`.

## Not built (marked "not built yet" in the UI where visible)
AI companion and provider layer · personal memory · Glow (skincare/wellness) · phase-association analytics · Quran verses (dataset ships **empty**; I did not type verses from memory because accuracy cannot be guaranteed, see `backend/app/data/quran_verses.json` and docs) · favourites · onboarding flow · notifications/push · consent UI · memory management · Alembic models for conversations/memories/skincare/routines · Framer Motion is used only for page transitions · no per-symptom charts, no hydration/sleep trend charts.

## Tested (in my Linux sandbox)
- Backend: 16 pytest tests pass (cycle engine, auth, 401 on all protected routes, CSRF rejection, cookie HttpOnly, rate limit, period CRUD/validation/duplicates, check-ins, profile/prefs/export/delete, honest Quran/AI states) — on **SQLite**.
- Alembic upgrade → downgrade → upgrade on **SQLite**.
- Live smoke test: uvicorn + curl login, summary, 401 when unauthenticated.
- Frontend: `tsc --noEmit` clean, `vite build` succeeds, 3 vitest tests pass (calendar helpers).

## NOT tested
- **PostgreSQL** (none in sandbox): migration and the app have never run against it. Expect it to work (standard SQLAlchemy types) but confirm.
- Windows/PowerShell scripts (never executed). iPhone/Safari install and layout (no device or browser here); responsive layout is by design, not verified visually. Service worker behaviour in a real browser. Frontend screens were never rendered or click-tested end to end. Production cookie flags (Secure/SameSite=Strict) not exercised over HTTPS.

## Security limitations
No at-rest app-level encryption, no 2FA, no password reset flow, no CSP, in-memory rate limiter, JWT sessions not revocable, no audit log, no consent UI, no automated backups. Not security-reviewed; not legally reviewed for GDPR. Details in `docs/privacy-and-security.md`.

## Windows setup (exact)
```
Set-ExecutionPolicy -Scope Process Bypass
.\setup.ps1
psql -U postgres        # then: CREATE USER periodqueen WITH PASSWORD '...'; CREATE DATABASE periodqueen OWNER periodqueen; \q
cd backend
.\.venv\Scripts\alembic upgrade head
.\.venv\Scripts\python -m app.cli create-user you@example.com "Eman"
cd ..
.\start-backend.ps1      # window 1
.\start-frontend.ps1     # window 2  → http://localhost:5173
```

## Recommended next milestone
Run it on your machine and fix whatever breaks on PostgreSQL/Windows; try it on an iPhone over HTTPS; then add onboarding + consent records, and the verified Quran dataset.
