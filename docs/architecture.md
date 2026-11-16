# Architecture
Modular monolith. Browser (PWA) → same-origin `/api` → FastAPI → PostgreSQL. No other services.
- **Auth:** single user created via CLI. Login sets an HttpOnly session cookie (signed JWT, 12h) and a readable CSRF cookie; state-changing requests must echo it in `X-CSRF-Token`. Login is rate limited (5 per 5 min per IP+email, in memory).
- **Cycle engine** (`modules/cycle_tracking/engine.py`): pure functions. Cycle length = days between consecutive logged period starts (15–90 only). Prediction = last start + mean length (falls back to a user-entered typical length, labelled). Phase: menstrual while bleeding, ovulation assumed ~14 days before predicted next period (population heuristic).
- **Quran:** served only from `app/data/quran_verses.json` entries marked `verified: true`. The file ships empty.
- **AI:** `/api/companion/status` reports disabled. No provider is called.
- **Frontend:** feature folders, `services/api.ts` is the only network layer, theme via CSS variables on `<html data-phase>`.
