# API reference (all under /api; everything except /health and /auth/login needs the session cookie; non-GET also needs X-CSRF-Token)
| Method | Path | Purpose |
|---|---|---|
| GET | /health | liveness |
| POST | /auth/login · /auth/logout | sign in / out |
| GET | /auth/me | current user |
| GET/PUT | /profile | display name, optional typical lengths |
| GET/PATCH | /preferences | theme_mode, reduce_motion |
| GET/POST | /periods | list / create |
| PUT/DELETE | /periods/{id} | edit / delete |
| GET | /cycle/summary | stats and **estimates** |
| GET/PUT | /checkins | list / upsert by day (all fields optional) |
| GET | /quran/daily | verified verse or `available:false` |
| GET | /companion/status | always `enabled:false` in this build |
| GET | /account/export | JSON export |
| DELETE | /account | delete user and data |
Interactive docs at /docs in development only.
