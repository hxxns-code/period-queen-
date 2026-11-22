# API reference (`/api`)
Everything except `/health` and `/auth/login` needs the session cookie; non-GET also needs `X-CSRF-Token`. Writes of health data also need current consent (`403 consent_required`). Sensitive actions need recent password confirmation (`403 reauth_required` → `POST /auth/reauth`).
| Method | Path | Notes |
|---|---|---|
| GET | /health | liveness |
| POST | /auth/login · /auth/logout · /auth/logout-all | 429 + `Retry-After` when throttled |
| GET | /auth/me | email, name, onboarding and consent status |
| POST | /auth/reauth · /auth/change-password | change revokes all other sessions |
| GET/POST | /consent | current state + history; POST `{purpose, granted}` |
| GET/PUT | /profile · /health-profile | optional answers keep unanswered vs none |
| PATCH/GET | /preferences | theme, reduce_motion, timezone |
| POST | /onboarding/complete | |
| GET/POST | /periods | create validates future dates, overlap, duration, open periods |
| PUT/DELETE | /periods/{id} | PUT requires `version` (409 on conflict) |
| GET | /cycle/summary | logged stats + estimate ranges, confidence, notes |
| GET | /checkins · /checkins/{day} | |
| PATCH | /checkins/{day} | merge semantics; explicit null clears |
| GET | /insights?days= | only logged data; phase patterns need ≥3 cycles and ≥4 days per phase |
| GET/POST | /glow/routines · PATCH/DELETE /glow/routines/{id} · PUT /glow/completions | |
| GET | /account/export | re-auth required |
| POST | /account/delete | re-auth + `{"confirm":"DELETE"}` |
| GET | /quran/daily · /companion/status | verse only from a verified dataset (ships empty); companion reports disabled |
Interactive docs at `/docs` in development only.

## Added in the feature pass
| Method | Path | Notes |
|---|---|---|
| GET | /companion/status | configured? consent? share-context? (never returns the key) |
| GET/POST/DELETE | /companion/conversations(/{id}) | list, create, open, delete one or all |
| POST | /companion/conversations/{id}/messages | 503 `ai_not_configured`, 403 `ai_consent_required`, 429 limit; urgent/crisis replies are local |
| GET/POST/PATCH/DELETE | /reminders(/{id}) | validated; `next` is the next planned local time |
| GET / POST | /reminders-pending, /reminders/{id}/ack | on-device delivery while the app is open |
| GET | /notifications/status | `push_available`, public VAPID key, device count |
| POST | /notifications/subscribe · unsubscribe · test | `test` returns delivered/failed/removed |
