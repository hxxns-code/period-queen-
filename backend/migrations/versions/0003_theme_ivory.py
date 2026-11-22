"""theme: allow 'ivory' (and fix the CHECK constraint that rejected 'neutral')

Migration 0001 created ck_theme without 'neutral', so choosing the neutral/ivory theme failed with an integrity error even
though the model and API allowed it. Alembic autogenerate does not compare CHECK constraints, so `alembic check` could not
see this. This migration renames the legacy value to 'ivory' and recreates the constraint.

Revision ID: 0003
Revises: 0002
"""
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

NEW = "theme_mode IN ('auto','menstrual','follicular','ovulatory','luteal','ivory')"
OLD = "theme_mode IN ('auto','menstrual','follicular','ovulatory','luteal')"


def upgrade() -> None:
    with op.batch_alter_table("user_preferences") as b:
        b.drop_constraint("ck_theme", type_="check")
    op.execute("UPDATE user_preferences SET theme_mode = 'ivory' WHERE theme_mode = 'neutral'")
    with op.batch_alter_table("user_preferences") as b:
        b.create_check_constraint("ck_theme", NEW)


def downgrade() -> None:
    with op.batch_alter_table("user_preferences") as b:
        b.drop_constraint("ck_theme", type_="check")
    op.execute("UPDATE user_preferences SET theme_mode = 'auto' WHERE theme_mode = 'ivory'")
    with op.batch_alter_table("user_preferences") as b:
        b.create_check_constraint("ck_theme", OLD)
