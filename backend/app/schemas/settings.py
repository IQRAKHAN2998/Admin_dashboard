from typing import Literal

from pydantic import BaseModel, Field, field_validator

# Documented options (see NOTES.md, Step 15 and the decisions table).
DisplayTimezone = Literal["UTC", "Asia/Karachi"]
DefaultCurrency = Literal["PKR"]


class SettingsRead(BaseModel):
    display_timezone: DisplayTimezone
    default_currency: DefaultCurrency
    low_stock_threshold: int


class SettingsUpdate(BaseModel):
    """Partial update for PATCH /settings. Only the fields sent are changed."""

    display_timezone: DisplayTimezone | None = None
    default_currency: DefaultCurrency | None = None
    low_stock_threshold: int | None = Field(default=None, ge=0)

    @field_validator("display_timezone", "default_currency", "low_stock_threshold")
    @classmethod
    def _not_null(cls, value: object) -> object:
        if value is None:
            raise ValueError("Must not be null")
        return value
