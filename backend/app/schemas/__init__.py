from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

Theme = Literal["auto", "menstrual", "follicular", "ovulatory", "luteal"]


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class ProfileIn(BaseModel):
    display_name: str | None = Field(default=None, max_length=100)
    typical_cycle_length: int | None = Field(default=None, ge=15, le=90)
    typical_period_length: int | None = Field(default=None, ge=1, le=15)


class ProfileOut(ProfileIn):
    model_config = ConfigDict(from_attributes=True)


class PreferencesIn(BaseModel):
    theme_mode: Theme | None = None
    reduce_motion: bool | None = None


class PreferencesOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    theme_mode: Theme
    reduce_motion: bool


class PeriodIn(BaseModel):
    start_date: date
    end_date: date | None = None
    intensity: Literal["spotting", "light", "medium", "heavy"] | None = None
    pain: int | None = Field(default=None, ge=0, le=10)
    notes: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def _dates(self):
        if self.end_date and self.end_date < self.start_date:
            raise ValueError("end_date cannot be before start_date")
        if self.end_date and (self.end_date - self.start_date).days > 20:
            raise ValueError("a period longer than 21 days is not accepted here; check the dates")
        return self


class PeriodOut(PeriodIn):
    model_config = ConfigDict(from_attributes=True)
    id: str

    @field_validator("id", mode="before")
    @classmethod
    def _id(cls, v):
        return str(v)


class CheckInIn(BaseModel):
    day: date
    mood: int | None = Field(default=None, ge=1, le=5)
    energy: int | None = Field(default=None, ge=1, le=5)
    pain: int | None = Field(default=None, ge=0, le=10)
    skin: int | None = Field(default=None, ge=1, le=5)
    sleep_hours: int | None = Field(default=None, ge=0, le=24)
    hydration_glasses: int | None = Field(default=None, ge=0, le=30)
    symptoms: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("symptoms")
    @classmethod
    def _sym(cls, v):
        return [s.strip()[:40] for s in v if s.strip()]


class CheckInOut(CheckInIn):
    @field_validator("symptoms", mode="before")
    @classmethod
    def _split(cls, v):
        return [s for s in v.split(",") if s] if isinstance(v, str) else (v or [])

    model_config = ConfigDict(from_attributes=True)
