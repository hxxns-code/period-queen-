# BUILD_REPORT: feature restoration pass (AI companion, notifications, reminders, daily Quran, ivory theme)

Built on the existing project (auth, PostgreSQL schema, migrations, tracking and the frontend were preserved; user data survives the new migrations, checked by upgrading an existing populated database). The previous original ZIP and the pre-pass snapshot were not modified. I could not touch your GitHub repo. All test data is synthetic.

## Tests actually run (Linux sandbox, Python 3.12, Node 22)
| Check | Result |
|---|---|
| Backend pytest (SQLite) | **147 passed** |
| Frontend vitest (jsdom, incl. axe accessibility checks) | **76 passed** in 9 files |
| `tsc --noEmit`, `vite build` | clean / succeeds |
| Migrations 0001→0005 up, down, up, `alembic check` | pass **on SQLite only** |
| Migrated-schema tests (real migrations, every theme saved, legacy rows converted) | pass |
| `check-pwa.mjs`, `check-contrast.mjs` (20 palette pairs ≥ 4.5:1, calculated) | pass |
| `npm audit`, `pip-audit` | 0 vulnerabilities |
| Real Chromium: chat through the real backend adapter against a **stand-in AI server (canned text, not a model)** | consent gate → reply → clinician note → urgent banner; urgent message did **not** reach the stand-in; cycle summary reached it only after the switch |
| Real Chromium: ivory chosen via the UI | saved, applied, survives reload |
| Real Chromium: Arabic verse rendering | Amiri Quran font, `dir="rtl"`, readable |
| Push delivery crypto | a local stand-in push service verified the VAPID signature and **decrypted the payload with the subscriber's key**; the worker path (due reminder → send → decrypt) passes |

## NOT verified (do not assume these work)
- **Any real AI provider** (Anthropic / OpenAI-compatible). Only HTTP shapes against mocks and a canned stand-in.
- **Delivery through a real push service** (Apple/Google/Mozilla), a real browser subscribing, a notification **appearing on a phone**, and the reminder worker as a long-running service. Headless Chromium refused notification permission, so I tested the service worker's push/click handlers in a sandbox instead. Use "send a test" on the real device.
- **PostgreSQL**, the **Windows scripts** (never executed), and **iPhone/Safari** (incl. installing to the Home Screen, which iOS requires for push).
- Quran verses are **mechanically cross-checked, not scholar-reviewed**.

## 1. AI companion: implemented, needs your provider
Provider-independent (`anthropic`, `openai_compatible`), server-side key, conversations stored encrypted, consent gate, opt-in cycle-summary sharing (nothing personal by default), safety layer that answers urgent/crisis messages locally without calling any provider, rate limit, friendly error states, no logging of content. Details: `docs/ai-companion.md`. Without configuration it says so and sends nothing.
## 2-3. Notifications and reminders: implemented, two clearly separate modes
Server push (works when closed; needs VAPID keys + `start-worker.ps1` + HTTPS + registered device) and on-device (only while open). Reminder types: period upcoming (estimate), did-it-start, daily check-in, custom once/daily/weekly; create/edit/pause/delete; timezone and DST handled; lock-screen text generic by default. Details: `docs/notifications.md`. The app never claims delivery unless the server reports it.
## 4. Daily Quran: 20 passages, cross-checked
Arabic and Saheeh International translation from QuranEnc via quran-json (CC BY 4.0), cross-checked against an independent dataset (all 6,236 verses agree; shipped passages agree on letters, 8 of 20 also on every diacritic, the rest differ only in mark conventions). Attribution shown in the app. Some Uthmani text begins with the ۞ section marker (it is part of the source text). Please have someone who reads Arabic review the file; read the QuranEnc terms before any public release. Details: `docs/quran-dataset.md`.
## 5. Ivory theme: fixed (root cause in `docs/FEATURE_AUDIT.md`)

## Database migrations added
`0003` theme CHECK fix, `neutral` → `ivory` · `0004` conversations, messages, `ai_share_context` · `0005` reminders, push_subscriptions, `notification_detail` (+ its CHECK).

## Environment variables added (`backend/.env.example`)
`AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` (required with a provider), `AI_BASE_URL`, `AI_TIMEOUT_SECONDS`, `AI_MAX_TOKENS`, `AI_MESSAGES_PER_HOUR`, `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`. `python -m app.tools.check_env` validates them without printing secrets.

## External setup required
An AI provider account and key (paid; your choice of provider/model). For push: HTTPS hosting, VAPID keys (`python -m app.tools.generate_vapid`), a running worker, and the app installed to the Home Screen on iPhone.

## Windows commands (PowerShell, from the project folder)
```
powershell -ExecutionPolicy Bypass -File .\setup.ps1          # first time (pip now also installs pywebpush, cryptography)
cd backend
.\.venv\Scripts\alembic upgrade head                           # applies 0003-0005 to your existing database
.\.venv\Scripts\python -m app.tools.generate_vapid             # optional: push keys -> backend\.env
cd ..
powershell -ExecutionPolicy Bypass -File .\start-backend.ps1
powershell -ExecutionPolicy Bypass -File .\start-frontend.ps1
powershell -ExecutionPolicy Bypass -File .\start-worker.ps1    # optional: server push for reminders
```
Existing install: re-run `cd backend; .\.venv\Scripts\pip install -r requirements.txt` and `cd frontend; npm install` first.

## Remaining limitations
Keyword safety screening is blunt; the model can still be wrong. Reminder estimates are only as good as the cycle estimates. No 2FA. Legal/GDPR review still needed (the companion sends user text to a third party once enabled). See also the earlier security notes in `docs/privacy-and-security.md`.
