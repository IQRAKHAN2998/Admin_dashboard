from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class NotificationCreate(BaseModel):
    admin_id: int = Field(gt=0)
    title: str = Field(min_length=1, max_length=200)
    message: str = Field(min_length=1, max_length=5000)

    @field_validator("title", "message")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Must not be blank")
        return value


class NotificationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    admin_id: int
    type: str
    title: str
    message: str
    link: str | None
    is_read: bool
    created_at: datetime


class UnreadCountRead(BaseModel):
    unread: int


class MarkAllReadRead(BaseModel):
    updated: int
