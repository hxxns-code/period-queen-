# Production deployment

This project uses Cloudflare Pages for the frontend, a Render web service for the API, and Neon Postgres for persistent data. The Pages Function in `frontend/functions/api/[[path]].js` proxies same-origin `/api/*` calls to Render. It forwards the Cloudflare client IP and adds a shared proxy secret. The API rejects direct production API access without that secret; keep the Render URL private.

## Cloudflare Pages

- Root directory: `frontend`
- Build command: `npm ci && npm run build`
- Build output directory: `dist`
- Add runtime variables:
  - `API_ORIGIN`: the HTTPS Render service URL, for example `https://period-queen-api.onrender.com`
  - `API_PROXY_SECRET`: a random secret of at least 32 characters; configure the same value as a secret environment variable on Render.
- Add `API_PROXY_SECRET` as an encrypted/secret Pages variable. Do not use a `VITE_` prefix.

## Render

Use the repository Blueprint (`render.yaml`) and select the `period-queen-upload` branch. The service runs migrations on startup and checks `/api/health`. Set the following values when prompted:

- `DATABASE_URL`: Neon pooled connection string for the `periodqueen` database and the restricted `periodqueen_app` role. Use the SQLAlchemy driver form `postgresql+psycopg://...`; retain Neon TLS parameters.
- `SECRET_KEY`: random value with at least 32 characters.
- `NOTES_ENCRYPTION_KEY`: a valid Fernet key generated with `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`. Back it up securely. Losing it makes encrypted notes unreadable.
- `API_PROXY_SECRET`: the exact same random value set in Cloudflare Pages.
- `CORS_ORIGINS`: the exact public Cloudflare Pages origin, with no trailing slash.

Keep production secrets in provider secret stores only. Do not place them in Git, build arguments, frontend variables, or screenshots.

## Neon and existing data

The Neon production database is in Frankfurt. The app role is `periodqueen_app`; use its pooled connection string and keep the owner role for schema administration only. The database is currently empty. Local SQLite databases and local environment files are excluded from the repository and are not migrated. Create your first account from the Render Shell with `python -m app.cli create-user you@example.com "Your Name"`; the CLI prompts for a password.

## Security behavior

Production requires `SECRET_KEY`, `NOTES_ENCRYPTION_KEY`, and `API_PROXY_SECRET`. API calls use same-origin cookies and the existing CSRF protection. API responses retain no-store and security headers; production enables HSTS. The API trusts a client IP only after validating the shared Pages proxy secret. The health endpoint exposes only basic availability and is used by Render's health check.

AI and web push remain disabled unless separately configured. No local database contents are copied to Neon.
