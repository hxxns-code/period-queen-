# Architecture
Modular monolith. Browser (PWA) → same-origin `/api` → FastAPI → PostgreSQL. No other services.

```
backend/app/
  api/            routers: auth, consent, profile, periods, checkins, insights, glow, account, misc  + deps.py (session, CSRF, consent, re-auth)
  core/           config, security (Argon2id), crypto (Fernet), clock, tz
  models/         SQLAlchemy models
  modules/        authentication (sessions, throttling), cycle_tracking (engine), insights, quran
  tools/          backup, check_env
  cli.py          create-user, reset-password, clear-throttle, purge
frontend/src/
  app/            App (auth state machine, routing), AppContext (auth, prefs, theme, re-auth), Shell (nav)
  components/     design system: ui, Illustrations, Braid, CycleOrbit, Calendar, charts, forms
  features/       home, cycle, insights, companion, glow, profile (My Space), onboarding
  services/       api client, date helpers
  styles/         tokens (index.css) and generated phase themes (phases.css)
```

## Key decisions (plain language)
- **Sessions are rows in the database**, not self-contained tokens, so logout and "sign out everywhere" really end them.
- **Time:** timestamps are stored in UTC; "today" is computed in the user's timezone (default `Europe/Berlin`, changeable in My Space), never the server's.
- **Cycle engine** (`modules/cycle_tracking/engine.py`) keeps *logged* data separate from *estimates*. Next period is a range with a confidence label; ovulation is a rough range 14 days before the expected next period and is labelled as not medical, not for contraception. Open periods are assumed to bleed only for the first 3 days (history) or up to 14 days (current) before the app asks for an end date; no 10-day guess.
- **Editing periods:** each entry has a `version`; edits must send it, and a stale version returns 409, so one device can't silently overwrite another.
- **Check-ins use PATCH:** only the fields sent change; explicit `null` clears one field.
- **Theming:** four phase palettes plus a neutral palette used when the phase is unknown or the estimate isn't available. Registered CSS properties let theme changes transition smoothly. Reduced motion is honoured from the OS and from the in-app setting (including Framer Motion via `MotionConfig`).
- **Not optimistic:** theme/consent changes update the UI only after the server confirms.
- **PWA:** a small Vite plugin writes the precache list and CSP meta at build time. Navigations are network-first with the cached shell as fallback; API calls are never intercepted.
