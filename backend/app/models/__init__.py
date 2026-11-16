import uuid
from datetime import date, datetime, timezone

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base


def _now() -> datetime:
    return datetime.now(timezone.utc)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)


class User(Base, TimestampMixin):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    profile: Mapped["UserProfile"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")
    preferences: Mapped["UserPreferences"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")


class UserProfile(Base, TimestampMixin):
    __tablename__ = "user_profiles"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    display_name: Mapped[str | None] = mapped_column(String(100))
    # Optional self-reported values. NULL = unanswered (not "no").
    typical_cycle_length: Mapped[int | None] = mapped_column(Integer)
    typical_period_length: Mapped[int | None] = mapped_column(Integer)
    user: Mapped[User] = relationship(back_populates="profile")
    __table_args__ = (
        CheckConstraint("typical_cycle_length IS NULL OR typical_cycle_length BETWEEN 15 AND 90", name="ck_cycle_len"),
        CheckConstraint("typical_period_length IS NULL OR typical_period_length BETWEEN 1 AND 15", name="ck_period_len"),
    )


class UserPreferences(Base, TimestampMixin):
    __tablename__ = "user_preferences"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    theme_mode: Mapped[str] = mapped_column(String(20), default="auto")
    reduce_motion: Mapped[bool] = mapped_column(Boolean, default=False)
    user: Mapped[User] = relationship(back_populates="preferences")
    __table_args__ = (
        CheckConstraint("theme_mode IN ('auto','menstrual','follicular','ovulatory','luteal')", name="ck_theme"),
    )


class ConsentRecord(Base, TimestampMixin):
    __tablename__ = "consent_records"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    purpose: Mapped[str] = mapped_column(String(64))
    granted: Mapped[bool] = mapped_column(Boolean)


class PeriodEntry(Base, TimestampMixin):
    __tablename__ = "period_entries"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date)
    intensity: Mapped[str | None] = mapped_column(String(10))
    pain: Mapped[int | None] = mapped_column(Integer)
    notes: Mapped[str | None] = mapped_column(Text)
    __table_args__ = (
        UniqueConstraint("user_id", "start_date", name="uq_period_user_start"),
        CheckConstraint("end_date IS NULL OR end_date >= start_date", name="ck_period_dates"),
        CheckConstraint("pain IS NULL OR pain BETWEEN 0 AND 10", name="ck_period_pain"),
        CheckConstraint("intensity IS NULL OR intensity IN ('spotting','light','medium','heavy')", name="ck_period_intensity"),
    )


class DailyCheckIn(Base, TimestampMixin):
    __tablename__ = "daily_checkins"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date)
    mood: Mapped[int | None] = mapped_column(Integer)
    energy: Mapped[int | None] = mapped_column(Integer)
    pain: Mapped[int | None] = mapped_column(Integer)
    skin: Mapped[int | None] = mapped_column(Integer)
    sleep_hours: Mapped[int | None] = mapped_column(Integer)
    hydration_glasses: Mapped[int | None] = mapped_column(Integer)
    symptoms: Mapped[str | None] = mapped_column(Text)
    __table_args__ = (
        UniqueConstraint("user_id", "day", name="uq_checkin_user_day"),
        CheckConstraint("mood IS NULL OR mood BETWEEN 1 AND 5", name="ck_mood"),
        CheckConstraint("energy IS NULL OR energy BETWEEN 1 AND 5", name="ck_energy"),
        CheckConstraint("pain IS NULL OR pain BETWEEN 0 AND 10", name="ck_pain"),
        CheckConstraint("skin IS NULL OR skin BETWEEN 1 AND 5", name="ck_skin"),
        CheckConstraint("sleep_hours IS NULL OR sleep_hours BETWEEN 0 AND 24", name="ck_sleep"),
        CheckConstraint("hydration_glasses IS NULL OR hydration_glasses BETWEEN 0 AND 30", name="ck_hydration"),
    )
