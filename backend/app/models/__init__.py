import uuid
from datetime import date, datetime

from sqlalchemy import (Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, String, Text,
                        UniqueConstraint, Uuid)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core import clock
from app.core.crypto import EncryptedText
from app.database.session import Base


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=clock.now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=clock.now, onupdate=clock.now)


def _uid() -> Mapped[uuid.UUID]:
    return mapped_column(Uuid, primary_key=True, default=uuid.uuid4)


def _user_fk(unique: bool = False) -> Mapped[uuid.UUID]:
    return mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=unique, index=not unique)


class User(Base, TimestampMixin):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = _uid()
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    profile: Mapped["UserProfile"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")
    preferences: Mapped["UserPreferences"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")


class AuthSession(Base):
    """Server-side session. The cookie holds a random token; only its HMAC is stored here."""
    __tablename__ = "sessions"
    id: Mapped[uuid.UUID] = _uid()
    user_id: Mapped[uuid.UUID] = _user_fk()
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    csrf_token: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=clock.now)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=clock.now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    recent_auth_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    user_agent: Mapped[str | None] = mapped_column(String(200))


class LoginAttempt(Base):
    """Failed-login record for throttling. `key` is an HMAC of ip/email, so emails are not stored in clear."""
    __tablename__ = "login_attempts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scope: Mapped[str] = mapped_column(String(12))
    key: Mapped[str] = mapped_column(String(64))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=clock.now)
    __table_args__ = (Index("ix_attempt_scope_key_at", "scope", "key", "at"),)


class UserProfile(Base, TimestampMixin):
    __tablename__ = "user_profiles"
    id: Mapped[uuid.UUID] = _uid()
    user_id: Mapped[uuid.UUID] = _user_fk(unique=True)
    display_name: Mapped[str | None] = mapped_column(String(100))
    typical_cycle_length: Mapped[int | None] = mapped_column(Integer)
    typical_period_length: Mapped[int | None] = mapped_column(Integer)
    onboarding_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    user: Mapped[User] = relationship(back_populates="profile")
    __table_args__ = (
        CheckConstraint("typical_cycle_length IS NULL OR typical_cycle_length BETWEEN 15 AND 90", name="ck_cycle_len"),
        CheckConstraint("typical_period_length IS NULL OR typical_period_length BETWEEN 1 AND 15", name="ck_period_len"),
    )


class UserPreferences(Base, TimestampMixin):
    __tablename__ = "user_preferences"
    id: Mapped[uuid.UUID] = _uid()
    user_id: Mapped[uuid.UUID] = _user_fk(unique=True)
    theme_mode: Mapped[str] = mapped_column(String(20), default="auto")
    reduce_motion: Mapped[bool] = mapped_column(Boolean, default=False)
    timezone: Mapped[str] = mapped_column(String(64), default="Europe/Berlin", server_default="Europe/Berlin")
    notification_detail: Mapped[str] = mapped_column(String(10), default="private", server_default="private")  # private = generic lock-screen text
    ai_share_context: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")  # cycle summary may be sent to the AI provider
    user: Mapped[User] = relationship(back_populates="preferences")
    __table_args__ = (
        CheckConstraint("theme_mode IN ('auto','menstrual','follicular','ovulatory','luteal','ivory')", name="ck_theme"),
        CheckConstraint("notification_detail IN ('private','detailed')", name="ck_notif_detail"),
    )


class ConsentRecord(Base):
    """Append-only history. The latest row per purpose is the current state."""
    __tablename__ = "consent_records"
    id: Mapped[uuid.UUID] = _uid()
    user_id: Mapped[uuid.UUID] = _user_fk()
    purpose: Mapped[str] = mapped_column(String(64))
    granted: Mapped[bool] = mapped_column(Boolean)
    version: Mapped[str] = mapped_column(String(20), default="legacy", server_default="legacy")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=clock.now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=clock.now, onupdate=clock.now)


class HealthProfile(Base, TimestampMixin):
    """Optional disclosures. *_status distinguishes 'unanswered' from an explicit 'none'."""
    __tablename__ = "health_profiles"
    id: Mapped[uuid.UUID] = _uid()
    user_id: Mapped[uuid.UUID] = _user_fk(unique=True)
    conditions_status: Mapped[str] = mapped_column(String(12), default="unanswered", server_default="unanswered")
    conditions_text: Mapped[str | None] = mapped_column(EncryptedText)
    medications_status: Mapped[str] = mapped_column(String(12), default="unanswered", server_default="unanswered")
    medications_text: Mapped[str | None] = mapped_column(EncryptedText)
    allergies_status: Mapped[str] = mapped_column(String(12), default="unanswered", server_default="unanswered")
    allergies_text: Mapped[str | None] = mapped_column(EncryptedText)
    skin_type: Mapped[str | None] = mapped_column(String(20))
    skin_concerns: Mapped[str | None] = mapped_column(EncryptedText)
    __table_args__ = tuple(
        CheckConstraint(f"{c}_status IN ('unanswered','none','reported')", name=f"ck_{c}_status")
        for c in ("conditions", "medications", "allergies")
    ) + (CheckConstraint("skin_type IS NULL OR skin_type IN ('dry','oily','combination','normal','sensitive')", name="ck_skin_type"),)


class PeriodEntry(Base, TimestampMixin):
    __tablename__ = "period_entries"
    id: Mapped[uuid.UUID] = _uid()
    user_id: Mapped[uuid.UUID] = _user_fk()
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date)
    intensity: Mapped[str | None] = mapped_column(String(10))
    pain: Mapped[int | None] = mapped_column(Integer)
    notes: Mapped[str | None] = mapped_column(EncryptedText)
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")  # optimistic concurrency
    __table_args__ = (
        UniqueConstraint("user_id", "start_date", name="uq_period_user_start"),
        CheckConstraint("end_date IS NULL OR end_date >= start_date", name="ck_period_dates"),
        CheckConstraint("pain IS NULL OR pain BETWEEN 0 AND 10", name="ck_period_pain"),
        CheckConstraint("intensity IS NULL OR intensity IN ('spotting','light','medium','heavy')", name="ck_period_intensity"),
    )


class DailyCheckIn(Base, TimestampMixin):
    __tablename__ = "daily_checkins"
    id: Mapped[uuid.UUID] = _uid()
    user_id: Mapped[uuid.UUID] = _user_fk()
    day: Mapped[date] = mapped_column(Date)
    mood: Mapped[int | None] = mapped_column(Integer)
    energy: Mapped[int | None] = mapped_column(Integer)
    pain: Mapped[int | None] = mapped_column(Integer)
    skin: Mapped[int | None] = mapped_column(Integer)
    sleep_hours: Mapped[int | None] = mapped_column(Integer)
    hydration_glasses: Mapped[int | None] = mapped_column(Integer)
    symptoms: Mapped[str | None] = mapped_column(EncryptedText)
    __table_args__ = (
        UniqueConstraint("user_id", "day", name="uq_checkin_user_day"),
        CheckConstraint("mood IS NULL OR mood BETWEEN 1 AND 5", name="ck_mood"),
        CheckConstraint("energy IS NULL OR energy BETWEEN 1 AND 5", name="ck_energy"),
        CheckConstraint("pain IS NULL OR pain BETWEEN 0 AND 10", name="ck_pain"),
        CheckConstraint("skin IS NULL OR skin BETWEEN 1 AND 5", name="ck_skin"),
        CheckConstraint("sleep_hours IS NULL OR sleep_hours BETWEEN 0 AND 24", name="ck_sleep"),
        CheckConstraint("hydration_glasses IS NULL OR hydration_glasses BETWEEN 0 AND 30", name="ck_hydration"),
    )


class RoutineItem(Base, TimestampMixin):
    __tablename__ = "routine_items"
    id: Mapped[uuid.UUID] = _uid()
    user_id: Mapped[uuid.UUID] = _user_fk()
    kind: Mapped[str] = mapped_column(String(10))
    name: Mapped[str] = mapped_column(String(120))
    note: Mapped[str | None] = mapped_column(EncryptedText)
    position: Mapped[int] = mapped_column(Integer, default=0)
    __table_args__ = (CheckConstraint("kind IN ('morning','evening','wellness')", name="ck_routine_kind"),)


class RoutineCompletion(Base):
    __tablename__ = "routine_completions"
    id: Mapped[uuid.UUID] = _uid()
    user_id: Mapped[uuid.UUID] = _user_fk()
    item_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("routine_items.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date)
    __table_args__ = (UniqueConstraint("item_id", "day", name="uq_completion_item_day"),)


class Conversation(Base, TimestampMixin):
    __tablename__ = "conversations"
    id: Mapped[uuid.UUID] = _uid()
    user_id: Mapped[uuid.UUID] = _user_fk()
    title: Mapped[str | None] = mapped_column(EncryptedText)


class Message(Base):
    __tablename__ = "messages"
    id: Mapped[uuid.UUID] = _uid()
    conversation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = _user_fk()
    role: Mapped[str] = mapped_column(String(10))
    content: Mapped[str] = mapped_column(EncryptedText)
    safety: Mapped[str] = mapped_column(String(10), default="none", server_default="none")  # none | concern | urgent | crisis
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=clock.now, index=True)
    __table_args__ = (
        CheckConstraint("role IN ('user','assistant')", name="ck_message_role"),
        CheckConstraint("safety IN ('none','concern','urgent','crisis')", name="ck_message_safety"),
    )


class Reminder(Base, TimestampMixin):
    """kind: period_upcoming (N days before the estimated start), period_check (N days after it, if nothing was logged),
    daily_checkin, custom. time_local is wall-clock time in the user's timezone, so DST is handled correctly."""
    __tablename__ = "reminders"
    id: Mapped[uuid.UUID] = _uid()
    user_id: Mapped[uuid.UUID] = _user_fk()
    kind: Mapped[str] = mapped_column(String(20))
    title: Mapped[str | None] = mapped_column(EncryptedText)
    body: Mapped[str | None] = mapped_column(EncryptedText)
    time_local: Mapped[str] = mapped_column(String(5), default="09:00")
    recurrence: Mapped[str] = mapped_column(String(10), default="daily")  # once | daily | weekly | event
    weekdays: Mapped[str | None] = mapped_column(String(13))  # "0,2,4" Monday=0
    once_date: Mapped[date | None] = mapped_column(Date)
    offset_days: Mapped[int] = mapped_column(Integer, default=2)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    last_key: Mapped[str | None] = mapped_column(String(40))   # what was last delivered (a date or an estimated-start key): prevents repeats
    last_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        CheckConstraint("kind IN ('period_upcoming','period_check','prediction_updated','daily_checkin','custom')", name="ck_reminder_kind"),
        CheckConstraint("recurrence IN ('once','daily','weekly','event')", name="ck_reminder_recurrence"),
        CheckConstraint("offset_days BETWEEN 0 AND 14", name="ck_reminder_offset"),
    )


class PushSubscription(Base, TimestampMixin):
    """One browser/device. The endpoint URL acts like a secret capability, and the auth key is encrypted at rest."""
    __tablename__ = "push_subscriptions"
    id: Mapped[uuid.UUID] = _uid()
    user_id: Mapped[uuid.UUID] = _user_fk()
    endpoint_hash: Mapped[str] = mapped_column(String(64), unique=True)
    endpoint: Mapped[str] = mapped_column(Text)
    p256dh: Mapped[str] = mapped_column(String(200))
    auth: Mapped[str] = mapped_column(EncryptedText)
    user_agent: Mapped[str | None] = mapped_column(String(200))
    last_success_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    failure_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class PersonalNote(Base, TimestampMixin):
    """A personal note written by Hassan for Eman. Content is stored EXACTLY as approved —
    never rewritten by the app. Only status='active' (and is_active) rows are readable."""
    __tablename__ = "personal_notes"
    id: Mapped[uuid.UUID] = _uid()
    content: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(32), default="just_because", server_default="just_because")
    status: Mapped[str] = mapped_column(String(16), default="draft", server_default="draft")  # draft | approved | active | archived
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    views: Mapped[list["PersonalNoteView"]] = relationship(back_populates="note", cascade="all, delete-orphan")
    __table_args__ = (
        CheckConstraint("category IN ('bad_day','feeling_low','need_laugh','overthinking','just_because')", name="ck_note_category"),
        CheckConstraint("status IN ('draft','approved','active','archived')", name="ck_note_status"),
        Index("ix_personal_notes_visible", "status", "is_active"),
    )


class PersonalNoteView(Base):
    """One display of a note to a user. Drives the no-repeat rotation and the admin view counts."""
    __tablename__ = "personal_note_views"
    id: Mapped[uuid.UUID] = _uid()
    note_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("personal_notes.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = _user_fk()
    viewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=clock.now, index=True)
    note: Mapped[PersonalNote] = relationship(back_populates="views")
