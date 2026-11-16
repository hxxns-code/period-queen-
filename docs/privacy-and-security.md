# Privacy and security
**Not legal advice. Not audited. Do not describe this app as GDPR-compliant.** Menstrual data is special-category data (GDPR Art. 9); get proper legal review before real use, especially if anyone other than the data subject operates it.
## Data collected (all entered by the user)
Email, optional name, period dates/flow/pain/notes, check-ins (mood, energy, pain, skin, sleep, water, symptom tags), theme preferences. Purpose: cycle tracking and personal insights. Stored: your PostgreSQL database only. No third-party processors in this build; no data leaves the server; no analytics; no external fonts/CDNs.
## Implemented
Argon2id hashing · HttpOnly session cookie (Secure + SameSite=Strict in production) · CSRF header check · login rate limit · strict CORS · `Cache-Control: no-store` on API · security headers · input validation (Pydantic + DB CHECKs) · ORM parameterised queries · no registration endpoint · export and delete endpoints · service worker never caches `/api`.
## Not implemented / limitations
- **No field-level or at-rest app encryption.** Use disk encryption / encrypted DB volume and encrypted backups. (The brief asked for "appropriate encryption"; this is a gap.)
- Rate limiter is per-process memory. No account lockout, no 2FA, no password reset flow (reset via CLI/DB).
- No Content-Security-Policy yet (add at the reverse proxy). Session JWT cannot be revoked before expiry.
- No audit logging, no consent UI, no retention policy automation, no backup tooling.
- Future AI use requires explicit consent, a DPA with the provider, and a transfer assessment if outside the EEA.
## Rights
Access/portability: My Space → export. Erasure: My Space → delete account. Rectification: edit records in-app. Consent withdrawal UI: not built.
## Backups
Use `pg_dump` on a schedule, encrypt the dump, store off-server, test restores. Not automated here.
