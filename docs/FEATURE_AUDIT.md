# Phase 1 audit: the five features (before changes)
Snapshot taken before any edits (`pq-before-features`). Findings come from reading the code and, for the theme, reproducing the bug in a real browser.

| Feature | What existed | Missing / broken |
|---|---|---|
| **AI companion** | `Companion.tsx` was a static landing page with a disabled composer; `GET /companion/status` returned a hard-coded `enabled:false`; `AI_PROVIDER`/`AI_API_KEY` settings existed but nothing read them; consent purpose `external_ai` existed | no provider layer, no chat API, no conversations/messages tables, no safety layer, no chat UI |
| **Notifications** | a "not built yet" card in My Space; service worker had no `push` or `notificationclick` handlers | no permission handling, no subscriptions, no VAPID, no server-side delivery |
| **Reminders** | nothing (no model, route, UI, or scheduler) | everything |
| **Daily Quran** | loader + `GET /quran/daily` + a Home card; dataset file was `[]` | data; Arabic font; attribution; visible licence |
| **Ivory theme** | a theme called "neutral", labelled "ivory" in the UI; palette tokens; persistence via `PATCH /preferences` | see root cause below |

## Ivory root cause (reproduced)
1. **Choosing it never saved.** Migration `0001` created the check constraint `ck_theme` *without* `'neutral'`. The model and API allowed it, so the database rejected the update (integrity error) while the UI looked fine. My tests built the schema from the models (`create_all`), not from migrations, and `alembic check` does not compare CHECK constraints, so nothing caught it. In a real browser, clicking "ivory" left the theme on the cycle-phase colours.
2. **The palette wasn't ivory.** The "neutral" tokens used pink-grey surfaces and a pink glow, so even when applied it read as blush, not ivory.
3. **Flash on load.** The saved theme was only applied after the server answered.
Fixes: migration `0003` (renames to `ivory`, recreates the constraint, preserves rows), a true warm-ivory/cream/champagne palette with plum ink and gold hairlines, a remembered-theme cache (theme *name* only, never the phase), and a test that runs the real migrations and saves every theme.

## Other findings
No other dead buttons or TODOs. One latent issue fixed on the way: the notification-detail CHECK constraint is added by hand in migration `0005` because autogenerate omits CHECKs on added columns.
