# Cloud deployment (Cloudflare Pages + Render + Neon)

The deployment files are on the `deploy/cloudflare-render-neon` branch. This setup keeps the existing FastAPI authentication, Argon2id password hashing, HttpOnly/Secure/SameSite=Strict session cookie, CSRF header check, login rate limit, and no-registration design.

## Cloudflare Pages

Connect the private `hxxns-code/period-queen-` repository and select the `deploy/cloudflare-render-neon` branch.

- Root directory: `frontend`
- Build command: `npm ci && npm run build`
- Build output directory: `dist`
- Add the server-side Pages environment variable `API_ORIGIN` with the HTTPS Render API origin (for example, `https://period-queen-api.onrender.com`). Do not prefix it with `VITE_`; it is only used by the Pages Function.
- Deploy the Pages project, then use its exact production origin when setting Render's `CORS_ORIGINS`.

The Pages Function proxies only the existing `/api/*` routes, preserving the same-origin browser requests and cookies.

## Render

Create the Blueprint from this repository and branch. Render runs the Alembic migrations before starting the API and checks `/api/health`. The Blueprint generates `SECRET_KEY`; enter `DATABASE_URL` and the exact Pages origin in Render's environment settings. Keep these values in the provider's secret settings, never in Git.

Use a Neon application role with access only to the `periodqueen` database and `public` schema. The role needs table read/write access plus `CREATE` on `public` so Alembic can apply migrations; do not use the Neon owner or an admin role for the running app. Store its TLS connection URL in Render as `DATABASE_URL`, using the SQLAlchemy driver prefix `postgresql+psycopg://`.

## Neon

An empty Neon project, `period-queen-production`, is provisioned in AWS Europe Central (Frankfurt). No local database or health records were copied. The runtime database credentials are kept out of Git; create a scoped `periodqueen_app` role on the production branch before deployment.

## Create the single account

There is no public registration route. After the API is live, create the only user from the Render Shell:

```sh
python -m app.cli create-user you@example.com "Display Name"
```

The command prompts for the password twice and requires at least 12 characters. Do not put the password in a shell command or chat.

## Privacy and operational notes

Hosting a real account introduces Cloudflare, Render, and Neon as third-party service providers for the frontend, API, and database respectively. The database is in Frankfurt, but review current provider terms, data-processing agreements, access controls, and backup/retention settings before entering real menstrual health data. This app has not had a security or legal review; the cloud deployment does not make it GDPR-compliant. Neon Free and Render Free may suspend idle compute/services; check the provider limits and recovery behavior for the account.
