# Privacy and security
**Not legal advice. Not audited. Do not describe this app as GDPR-compliant.** Menstrual data is special-category data (GDPR Art. 9); get proper legal review before real use, especially if anyone other than the data subject operates it.

## Data collected (all entered by the user)
Email, optional name, period dates/flow/pain/notes, check-ins (mood, energy, pain, skin, sleep, water, symptom tags), theme preferences. Purpose: cycle tracking and personal insights. For a self-hosted installation, data is stored in your PostgreSQL database; no analytics or external fonts/CDNs are used. When using the cloud target described in [deployment-cloud.md](deployment-cloud.md), the hosting providers process requests and store data as described there.

## Implemented
Argon2id hashing · HttpOnly session cookie (Secure + SameSite=Strict in production) · CSRF header check · login rate limit · strict CORS · `Cache-Control: no-store` on API · security headers including a restrictive Content-Security-Policy · input validation (Pydantic + DB CHECKs) · ORM parameterised queries · no registration endpoint · export and delete endpoints · service worker never caches `/api`.

## Not implemented / limitations
- **No field-level or application-managed at-rest encryption.** Use platform storage encryption, encrypted backups, and encrypted local devices.
- Rate limiter is per-process memory. No account lockout, no 2FA, no password reset flow (reset via CLI/DB).
- Session JWT cannot be revoked before expiry.
- No audit logging, no consent UI, no retention policy automation, no backup tooling.
- Future AI use requires explicit consent, a DPA with the provider, and a transfer assessment if outside the EEA.

## Rights
Access/portability: My Space → export. Erasure: My Space → delete account. Rectification: edit records in-app. Consent withdrawal UI: not built.

## Backups
Use `pg_dump` on a schedule, encrypt the dump, store off-server, test restores. Not automated here.

## Cloud deployment impact
The Cloudflare Pages + Render + Neon setup described in [deployment-cloud.md](deployment-cloud.md) sends web requests to Cloudflare, runs the API on Render, and stores health data in a Neon PostgreSQL project in Frankfurt. No local database or health records are copied by the deployment setup. These services become third-party providers when the app is deployed; review their current terms, data-processing agreements, support access, and backup/retention controls before entering real health data. The app remains single-user, and the Render service should use the scoped database role documented in the deployment guide.
