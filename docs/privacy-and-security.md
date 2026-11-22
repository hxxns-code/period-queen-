# Privacy and security

**Not legal advice. Not independently audited. Do not describe this app as "GDPR-compliant".** Menstrual data is special-category data (GDPR Art. 9). Get legal review before real use, especially if anyone other than the data subject operates the server.

## What is collected, why, where it lives
| Data | Purpose | Stored |
|---|---|---|
| email, password hash (Argon2id) | sign-in | PostgreSQL |
| name, usual cycle/period length, timezone, theme | personalisation, estimates | PostgreSQL |
| period dates, flow, pain, notes | cycle tracking and estimates | PostgreSQL (notes encrypted) |
| check-ins (mood, energy, pain, skin, sleep, water, symptoms) | insights | PostgreSQL (symptoms encrypted) |
| optional conditions/medications/allergies/skin concerns | future personalisation; never used for estimates | PostgreSQL (encrypted) |
| routines (skincare, wellbeing) | Glow | PostgreSQL (notes encrypted) |
| companion chats | the AI companion | PostgreSQL (encrypted); message text goes to the AI provider only with consent |
| reminders, push subscriptions | reminders and notifications | PostgreSQL (titles, notes and subscription keys encrypted) |
| consent history | proof of consent | PostgreSQL |
| session records (hashed token, user agent, times) | sign-in sessions | PostgreSQL |
| failed-login records (HMAC of IP/email, time) | throttling; purged after 2 hours | PostgreSQL |

No analytics, ads, CDNs or external fonts. **If you enable the AI companion**, the user's chat messages (and, only if she switches it on, an estimated cycle summary) are sent to the AI provider you configure, only after explicit consent (`external_ai`, off by default, withdrawable). That makes the provider a processor: you need its data-processing terms and, if it is outside the EEA, a transfer assessment. Push notifications are routed through the browser vendor's push service (end-to-end encrypted payloads). Chats and reminders are stored encrypted in your database.

## Implemented controls
- **Sessions:** server-side, revocable. Cookie holds a random token; the database stores only its HMAC. Idle timeout 7 days, absolute 30 days (configurable). Login always issues a new session and revokes the previous one. Logout revokes server-side (replaying the old token fails: tested). "Sign out everywhere" and password change revoke all sessions.
- **Cookies:** HttpOnly session cookie; `Secure` + `SameSite=Strict` in production, `Lax` in development.
- **CSRF:** per-session token compared in constant time on every non-GET request.
- **Re-authentication:** export and account deletion need a password confirmation within the last 5 minutes.
- **Throttling:** DB-backed (works across processes), bounded (old rows purged, 20 000 row cap), keyed by HMAC. Limits: 5 failures per IP+email / 15 min, 20 per IP / 15 min, 40 per email / hour. A stranger on another IP cannot lock the owner out via the IP+email limit; the per-email ceiling (40/h) could still be reached by a distributed attacker, which would block sign-in for up to an hour. Lift it with `python -m app.cli clear-throttle`. The client IP comes only from uvicorn's `--proxy-headers` with `--forwarded-allow-ips` set to your proxy; the app never parses `X-Forwarded-For` itself.
- **Consent:** versioned, append-only history; writes of health data are refused without current consent for `health_data_processing`; withdrawal blocks new writes but still allows viewing, export and deletion.
- **Field-level encryption** (Fernet) of notes, symptoms, health answers, product notes with `NOTES_ENCRYPTION_KEY`. See the honest model below.
- **Responses:** `Cache-Control: no-store` on all API responses; validation errors never echo submitted values; unhandled errors return generic messages and log only the exception class.
- **Headers:** API: CSP `default-src 'none'`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS (production). Frontend: CSP via `<meta>` in the production build plus `deploy/Caddyfile.example` for header-only directives (`frame-ancestors`).
- **Service worker** caches only the static shell. Verified in a real browser: 27 cached entries, none under `/api`.
- **Account deletion** deletes every user-owned table explicitly (and via cascades), revokes sessions.

## Field-level encryption: what it does and doesn't do
Protects against a leaked database dump or backup (the key is not in the database). Does **not** protect against someone who compromises the running server (it holds the key in memory), and the key sits in `.env` on that server. Trade-offs: encrypted columns can't be searched or filtered in SQL; **losing the key means losing those fields**; key rotation needs a re-encryption job (not built). Keep `NOTES_ENCRYPTION_KEY` backed up separately from database backups (password manager). In production the app refuses to start without it. Not encrypted: dates, numeric scores, email.

## Encryption at rest and backups
- Database-level encryption at rest comes from your hosting: use an encrypted disk/volume (e.g. LUKS, or your provider's encrypted volumes). The app cannot guarantee this; verify it on your host.
- `python -m app.tools.backup backup` runs `pg_dump` and encrypts the dump with `BACKUP_KEY` (Fernet). Encryption/decryption is unit-tested; **the `pg_dump` step has not been tested** (no PostgreSQL in the build environment). Restore: `python -m app.tools.backup restore FILE OUT.dump`, then `pg_restore`. Test a restore before you rely on it.
- Suggested retention: keep 30 daily backups, delete older. Backups are **not** edited on account deletion: copies persist until they expire. The deletion confirmation says so; adjust the wording if your retention differs.

## Your rights in the app
Access/portability: My Space → export (plain JSON, includes consent history). Rectification: edit entries. Erasure: My Space → delete account. Consent: My Space → privacy & consent (withdraw any time).

## Known limitations / needs review
- No 2FA. Password recovery is by the operator: `python -m app.cli reset-password EMAIL` (revokes all sessions).
- CSP allows `'unsafe-inline'` for **styles** (React/Framer Motion inline style attributes). Scripts are `'self'` only.
- No audit log, no automated retention jobs, no key rotation tooling, no rate limit on non-login endpoints.
- Server logs may include request paths such as `/api/checkins/2026-03-10` (dates, not content). Don't enable request-body logging.
- Legal items to review: lawful basis and Art. 9(2)(a) explicit consent wording, privacy notice text, records of processing, whether a DPIA is needed, hosting location and processor agreements, German-specific rules.
