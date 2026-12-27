from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.core.tz import valid_timezone

Theme = Literal["auto", "menstrual", "follicular", "ovulatory", "luteal", "ivory"]
Status = Literal["unanswered", "none", "reported"]


def _clean_tags(v: list[str]) -> list[str]:
    return [" ".join(s.replace(",", " ").split())[:40] for s in v if s and s.strip()]


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class PasswordIn(BaseModel):
    password: str = Field(min_length=1, max_length=256)


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=12, max_length=256)


class DeleteAccountIn(BaseModel):
    confirm: Literal["DELETE"]


class ProfileIn(BaseModel):
    display_name: str | None = Field(default=None, max_length=100)
    typical_cycle_length: int | None = Field(default=None, ge=15, le=90)
    typical_period_length: int | None = Field(default=None, ge=1, le=15)


class ProfileOut(ProfileIn):
    model_config = ConfigDict(from_attributes=True)


class PreferencesPatch(BaseModel):
    theme_mode: Theme | None = None
    reduce_motion: bool | None = None
    timezone: str | None = Field(default=None, max_length=64)
    ai_share_context: bool | None = None
    notification_detail: Literal["private", "detailed"] | None = None

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v):
        if v is not None and not valid_timezone(v):
            raise ValueError("unknown timezone")
        return v


class PreferencesOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    theme_mode: Theme
    reduce_motion: bool
    timezone: str
    ai_share_context: bool = False
    notification_detail: Literal["private", "detailed"] = "private"


class ConsentIn(BaseModel):
    purpose: Literal["health_data_processing", "external_ai"]
    granted: bool


class PeriodIn(BaseModel):
    start_date: date
    end_date: date | None = None
    intensity: Literal["spotting", "light", "medium", "heavy"] | None = None
    pain: int | None = Field(default=None, ge=0, le=10)
    notes: str | None = Field(default=None, max_length=2000)
    version: int | None = None  # required on update (optimistic concurrency)

    @model_validator(mode="after")
    def _dates(self):
        if self.end_date and self.end_date < self.start_date:
            raise ValueError("the end date can't be before the start date")
        if self.end_date and (self.end_date - self.start_date).days > 20:
            raise ValueError("a period longer than 21 days isn't accepted; please check the dates")
        return self


class PredictionOutcomeOut(BaseModel):
    expected: date
    actual_start: date
    difference_days: int  # actual minus expected (negative = early)
    timing: Literal["early", "on_time", "late"]
    cycle_length: int | None = None
    average_cycle_length: float | None = None


class PeriodOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    start_date: date
    end_date: date | None
    intensity: str | None
    pain: int | None
    notes: str | None
    version: int
    prediction_outcome: PredictionOutcomeOut | None = None

    @field_validator("id", mode="before")
    @classmethod
    def _id(cls, v):
        return str(v)


class CheckInPatch(BaseModel):
    """PATCH semantics: only fields present in the request are changed. An explicit null clears that field."""
    mood: int | None = Field(default=None, ge=1, le=5)
    energy: int | None = Field(default=None, ge=1, le=5)
    pain: int | None = Field(default=None, ge=0, le=10)
    skin: int | None = Field(default=None, ge=1, le=5)
    sleep_hours: int | None = Field(default=None, ge=0, le=24)
    hydration_glasses: int | None = Field(default=None, ge=0, le=30)
    symptoms: list[str] | None = Field(default=None, max_length=20)

    @field_validator("symptoms")
    @classmethod
    def _sym(cls, v):
        return None if v is None else _clean_tags(v)


class CheckInOut(BaseModel):
    day: date
    mood: int | None = None
    energy: int | None = None
    pain: int | None = None
    skin: int | None = None
    sleep_hours: int | None = None
    hydration_glasses: int | None = None
    symptoms: list[str] = Field(default_factory=list)
    model_config = ConfigDict(from_attributes=True)

    @field_validator("symptoms", mode="before")
    @classmethod
    def _split(cls, v):
        return [s for s in v.split(",") if s] if isinstance(v, str) else (v or [])


class HealthProfileIn(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    conditions_status: Status = "unanswered"
    conditions_text: str | None = Field(default=None, max_length=1000)
    medications_status: Status = "unanswered"
    medications_text: str | None = Field(default=None, max_length=1000)
    allergies_status: Status = "unanswered"
    allergies_text: str | None = Field(default=None, max_length=1000)
    skin_type: Literal["dry", "oily", "combination", "normal", "sensitive"] | None = None
    skin_concerns: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def _text_matches_status(self):
        for f in ("conditions", "medications", "allergies"):
            status, text = getattr(self, f"{f}_status"), getattr(self, f"{f}_text")
            if status != "reported" and text:
                raise ValueError(f"{f}: details can only be saved when the answer is 'reported'")
        return self


class RoutineItemIn(BaseModel):
    kind: Literal["morning", "evening", "wellness"]
    name: str = Field(min_length=1, max_length=120)
    note: str | None = Field(default=None, max_length=300)


class RoutineItemPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    note: str | None = Field(default=None, max_length=300)


class CompletionIn(BaseModel):
    item_id: str
    day: date
    done: bool


class ChatIn(BaseModel):
    content: str = Field(min_length=1, max_length=2000)

    @field_validator("content")
    @classmethod
    def _strip(cls, v):
        v = v.strip()
        if not v:
            raise ValueError("write a message first")
        return v


import re as _re

_HHMM = _re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


class ReminderIn(BaseModel):
    kind: Literal["period_upcoming", "period_check", "prediction_updated", "daily_checkin", "custom"]
    title: str | None = Field(default=None, max_length=80)
    body: str | None = Field(default=None, max_length=200)
    time_local: str = "09:00"
    recurrence: Literal["once", "daily", "weekly", "event"] | None = None
    weekdays: list[int] | None = None
    once_date: date | None = None
    offset_days: int | None = Field(default=None, ge=0, le=14)
    enabled: bool = True

    @field_validator("time_local")
    @classmethod
    def _t(cls, v):
        if not _HHMM.match(v):
            raise ValueError("time must look like 08:30")
        return v

    @field_validator("weekdays")
    @classmethod
    def _wd(cls, v):
        if v is not None and (any(d < 0 or d > 6 for d in v) or len(set(v)) != len(v)):
            raise ValueError("weekdays must be 0 (Monday) to 6 (Sunday), without repeats")
        return v

    @model_validator(mode="after")
    def _shape(self):
        if self.kind == "custom":
            if not (self.title and self.title.strip()):
                raise ValueError("give your reminder a title")
            self.recurrence = self.recurrence or "daily"
            if self.recurrence == "event":
                raise ValueError("custom reminders repeat daily or weekly, or happen once")
            if self.recurrence == "once" and not self.once_date:
                raise ValueError("choose a date for a one-off reminder")
            if self.recurrence == "weekly" and not self.weekdays:
                raise ValueError("choose at least one weekday")
        else:
            self.recurrence = "event" if self.kind.startswith("period") else "daily"
            if self.kind == "period_upcoming" and self.offset_days is None:
                self.offset_days = 2
            if self.kind == "period_check" and self.offset_days is None:
                self.offset_days = 1
        return self


class ReminderPatch(BaseModel):
    title: str | None = Field(default=None, max_length=80)
    body: str | None = Field(default=None, max_length=200)
    time_local: str | None = None
    weekdays: list[int] | None = None
    once_date: date | None = None
    offset_days: int | None = Field(default=None, ge=0, le=14)
    enabled: bool | None = None

    @field_validator("time_local")
    @classmethod
    def _t(cls, v):
        if v is not None and not _HHMM.match(v):
            raise ValueError("time must look like 08:30")
        return v


class PushSubscribeIn(BaseModel):
    endpoint: str = Field(min_length=20, max_length=2000)
    keys: dict[str, str]
    user_agent: str | None = Field(default=None, max_length=200)

    @field_validator("keys")
    @classmethod
    def _k(cls, v):
        if not (v.get("p256dh") and v.get("auth")) or len(v["p256dh"]) > 200 or len(v["auth"]) > 100:
            raise ValueError("subscription keys are missing or malformed")
        return v


class PushUnsubscribeIn(BaseModel):
    endpoint: str = Field(min_length=20, max_length=2000)


class AckIn(BaseModel):
    key: str = Field(min_length=1, max_length=40)


NoteCategory = Literal["bad_day", "feeling_low", "need_laugh", "overthinking", "just_because"]
NoteStatus = Literal["draft", "approved", "active", "archived"]


class NoteCreateIn(BaseModel):
    # Content is stored verbatim — never trimmed, re-cased or otherwise normalised.
    content: str = Field(min_length=1, max_length=2000)
    category: NoteCategory = "just_because"


class NotePatchIn(BaseModel):
    content: str | None = Field(default=None, min_length=1, max_length=2000)
    category: NoteCategory | None = None
    status: NoteStatus | None = None
