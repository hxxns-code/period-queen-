# Notifications and reminders

## Two different mechanisms (the app labels them separately)
| | Works when the app is closed? | Needs |
|---|---|---|
| **Server push** (Web Push) | yes | VAPID keys in `.env`, the **reminder worker running**, HTTPS, and this device registered (permission + subscription) |
| **On-device** | **no**, only while the app is open | notification permission |
If this device is registered for server push, the on-device path stays quiet to avoid duplicates.

## Setup
```
cd backend
.\.venv\Scripts\python -m app.tools.generate_vapid     # prints VAPID_PRIVATE_KEY / VAPID_PUBLIC_KEY / VAPID_SUBJECT: put them in .env
.\.venv\Scripts\alembic upgrade head
.\start-worker.ps1                                      # keep this running next to the API
```
Production: run the worker as a service (systemd, NSSM, ...). Without it nothing is pushed.
**iPhone:** web push works only for the installed Home Screen app (iOS 16.4 or later) and only after the user taps to allow notifications. Safari tabs can't receive push.

## Reminder types
`period_upcoming` (N days before the **estimated** start), `period_check` (N days after, only if no period was logged since), `daily_checkin` (skipped when she has already checked in), `custom` (once / daily / weekly). Create, edit, pause, delete in My Space. Period reminders appear as "waiting for cycle data" until estimates exist, and say they are estimates.

## Time and timezone
Times are wall-clock in the user's timezone (My Space), evaluated with the IANA zone database, so 09:00 stays 09:00 across daylight-saving changes. Spring-forward times that don't exist fire just after the gap; the repeated hour in autumn fires once. A reminder fires once per local day (or per estimated period), on its day, after its time. If the worker was down it still fires later that day, never for a day that has passed.

## Privacy
Push payloads are end-to-end encrypted to the device, but the **lock screen** shows the text. By default the text is generic ("a gentle reminder is waiting for you"); "show details on the lock screen" is opt-in. Subscription auth keys are encrypted at rest; endpoints are never logged.

## What was and wasn't tested
Tested: due-logic including DST edges and timezones; dispatch, retries, expired-subscription removal; the API; **the push request itself**: a local server standing in for a push service verified the VAPID signature and decrypted the payload with the subscriber's key (RFC 8291/8292); the service worker's push/click handlers (in a sandbox); on-device ticker logic; permission-state UI.
**Not tested:** delivery through a real push service (Apple, Google, Mozilla), a real browser subscribing, a notification actually appearing on a phone (headless Chromium refused notification permission), the worker running as a long-lived service. Use "send a test" in My Space on the real device to confirm.
