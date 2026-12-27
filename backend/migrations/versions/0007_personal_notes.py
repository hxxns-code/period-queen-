"""personal notes: tables + Hassan's initial collection (verbatim).

All 15 notes are seeded approved+active: Hassan has reviewed and approved this exact
collection ("only include the ones in the prompt"). Content is inserted EXACTLY as
provided â€” no trimming, recasing or punctuation changes, and nothing else is seeded.

Revision ID: 0007
Revises: 0006
"""
import uuid
from datetime import datetime, timezone

from alembic import op
import sqlalchemy as sa

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

# (category, content, active) â€” content preserved byte-for-byte from Hassan's text.
SEED = [
    ("bad_day", "bad day eman? its okay:)) im here for you, always a text away. you dont have to figure everything out today. one thing at a time, yeah?", True),
    ("bad_day", "hey eman, having a rough day? :(( well, unfortunately i cant fight the day for you but i can annoy you until it gets better HAHAHAHA", True),
    ("bad_day", "eman, just a reminder that youre doing better than you think. dont be too hard on yourself okay? :))", True),
    ("feeling_low", "hey feeling low eman? its okay. even the strongest people have days where they dont feel so strong. im here, always.", True),
    ("feeling_low", "eman, you know you dont always have to be okay right? you can have bad days too. im not going anywhere :))", True),
    ("feeling_low", "not every dictator has a great day everyday eman. what matters is making sure your citizens suffer equally HAHAHAHAHA. okay jokes aside, im here for you :))", True),
    ("need_laugh", "eman, have you considered that maybe the problem is that you havent had enough snacks today? very serious investigation. will need further research.", True),
    ("need_laugh", "breaking news: eman is required by law to smile at least once today. failure to comply will result in me being extremely annoying. thank you for your cooperation.", True),
    ("need_laugh", "hey eman, just checking if the world has stopped revolving around you yet. no? understandable. carry on HAHAHAHA", True),
    ("overthinking", "hey eman, stop being so mean to yourself :(( you wouldnt talk to someone you love like that, so why do it to yourself? be a little kinder to yourself okay?", True),
    ("overthinking", "eman, you dont need to have everything figured out right now. youre allowed to take your time. genuinely, you're doing okay :))", True),
    ("just_because", "hi eman:)) no particular reason for this note. just wanted to remind you that youre a very lovely human being and im very lucky to have you.", True),
    ("just_because", "just a little reminder that youll be in my bloodstream soon . thats it. thats the entire announcement. you may now continue with your day :))", True),
    ("just_because", "eman, i hope something makes you smile today. and if nothing does, well, i volunteer as tribute HAHAHAHA", True),
    ("just_because", "hey you. just wanted to say that im proud of you. not because of anything youve achieved, but simply because of the person you are. :))", True),
]


def upgrade() -> None:
    op.create_table(
        "personal_notes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=32), nullable=False, server_default="just_because"),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="draft"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("category IN ('bad_day','feeling_low','need_laugh','overthinking','just_because')", name="ck_note_category"),
        sa.CheckConstraint("status IN ('draft','approved','active','archived')", name="ck_note_status"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_personal_notes_visible", "personal_notes", ["status", "is_active"])

    op.create_table(
        "personal_note_views",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("note_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("viewed_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["note_id"], ["personal_notes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_personal_note_views_note_id"), "personal_note_views", ["note_id"])
    op.create_index(op.f("ix_personal_note_views_user_id"), "personal_note_views", ["user_id"])
    op.create_index(op.f("ix_personal_note_views_viewed_at"), "personal_note_views", ["viewed_at"])

    bind = op.get_bind()
    now = datetime.now(timezone.utc).isoformat()
    for category, content, active in SEED:
        bind.execute(
            sa.text(
                "INSERT INTO personal_notes (id, content, category, status, is_active, approved_at, created_at, updated_at)"
                " VALUES (:id, :content, :category, :status, :is_active, :approved_at, :now, :now)"
            ),
            {
                "id": uuid.uuid4().hex,
                "content": content,
                "category": category,
                "status": "active" if active else "draft",
                "is_active": bool(active),  # real boolean: PostgreSQL rejects int 1/0 bound to a boolean column
                "approved_at": now if active else None,
                "now": now,
            },
        )


def downgrade() -> None:
    op.drop_table("personal_note_views")
    op.drop_table("personal_notes")
