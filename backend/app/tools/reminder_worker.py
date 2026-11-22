"""Delivers due reminders as Web Push notifications. Run it next to the API:  python -m app.tools.reminder_worker
It checks every 30 seconds. Without it, server-delivered notifications are NOT sent (the app only shows reminders while it is open).
`--once` runs a single pass (useful for cron / testing)."""
import logging
import sys
import time

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.session import get_engine
from app.modules.reminders.service import dispatch_due
from app.modules.reminders.webpush import push_configured, send_push

log = logging.getLogger("periodqueen.worker")


def run_once() -> dict:
    with Session(get_engine()) as db:
        return dispatch_due(db, send_push)


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    if not push_configured(get_settings()):
        print("VAPID keys are not configured (run python -m app.tools.generate_vapid and set them in .env). Nothing to do.")
        return 1
    if "--once" in sys.argv:
        print(run_once()); return 0
    log.info("reminder worker started")
    while True:
        try:
            stats = run_once()
            if stats["sent"] or stats["failed"] or stats["removed"]:
                log.info("tick %s", stats)  # counts only; no content
        except Exception as e:  # noqa: BLE001
            log.warning("tick failed: %s", type(e).__name__)
        time.sleep(30)


if __name__ == "__main__":
    sys.exit(main())
