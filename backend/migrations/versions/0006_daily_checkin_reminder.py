"""reminder kinds: allow 'prediction_updated'; seed a nightly daily check-in reminder.

- The model/service gained a 'prediction_updated' reminder kind, but migration 0005's
  ck_reminder_kind does not allow it, so the API would reject it on a migrated database.
  This recreates the constraint with the new kind (same pattern as 0003).
- Existing accounts without any daily check-in reminder get one at 21:00 local, so they
  are prompted to log in for today each evening (skipped automatically once today's
  check-in exists). Users can edit, pause or delete it in My Space.
  Downgrade removes seeded-style 21:00 daily reminders (title/body empty).

Revision ID: 0006
Revises: 0005
"""
import uuid
from datetime import datetime, timezone

from alembic import op
import sqlalchemy as sa

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

NEW = "kind IN ('period_upcoming','period_check','prediction_updated','daily_checkin','custom')"
OLD = "kind IN ('period_upcoming','period_check','daily_checkin','custom')"


def upgrade() -> None:
    with op.batch_alter_table("reminders") as b:
        b.drop_constraint("ck_reminder_kind", type_="check")
        b.create_check_constraint("ck_reminder_kind", NEW)

    bind = op.get_bind()
    now = datetime.now(timezone.utc).isoformat()
    user_ids = [r[0] for r in bind.execute(sa.text("SELECT id FROM users"))]
    for uid in user_ids:
        exists = bind.execute(
            sa.text("SELECT 1 FROM reminders WHERE user_id = :uid AND kind = 'daily_checkin' LIMIT 1"),
            {"uid": str(uid)},
        ).first()
        if exists:
            continue
        bind.execute(
            sa.text(
                "INSERT INTO reminders (id, user_id, kind, title, body, time_local, recurrence,"
                " weekdays, once_date, offset_days, enabled, last_key, last_sent_at, created_at, updated_at)"
                " VALUES (:id, :uid, 'daily_checkin', NULL, NULL, '21:00', 'daily', NULL, NULL, 0, true, NULL, NULL,"
                " :now, :now)"
            ),
            {"id": uuid.uuid4().hex, "uid": str(uid), "now": now},
        )


def downgrade() -> None:
    bind = op.get_bind()
    bind.execute(
        sa.text("DELETE FROM reminders WHERE kind = 'daily_checkin' AND time_local = '21:00'"
                " AND title IS NULL AND body IS NULL")
    )
    with op.batch_alter_table("reminders") as b:
        b.drop_constraint("ck_reminder_kind", type_="check")
        b.create_check_constraint("ck_reminder_kind", OLD)
