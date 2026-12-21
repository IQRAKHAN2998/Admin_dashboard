from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.enums import UserStatus

PHONE_ALLOWED_CHARS = set("+-() ")


def _clean_name(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("Name must not be blank")
    return value


def _clean_phone(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    if not value:
        return None
    if not all(ch.isdigit() or ch in PHONE_ALLOWED_CHARS for ch in value):
        raise ValueError("Phone may contain only digits, spaces, '+', '-', '(' and ')'")
    return value


class UserCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=30)
    status: UserStatus = UserStatus.ACTIVE

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        return _clean_name(value)

    @field_validator("email")
    @classmethod
    def _validate_email(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("phone")
    @classmethod
    def _validate_phone(cls, value: str | None) -> str | None:
        return _clean_phone(value)


class UserUpdate(BaseModel):
    """Partial update. Only fields that are sent are changed. Phone may be set to null to clear it."""

    name: str | None = Field(default=None, min_length=1, max_length=100)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=30)
    status: UserStatus | None = None

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("Name must not be null")
        return _clean_name(value)

    @field_validator("email")
    @classmethod
    def _validate_email(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("Email must not be null")
        return value.strip().lower()

    @field_validator("status")
    @classmethod
    def _validate_status(cls, value: UserStatus | None) -> UserStatus | None:
        if value is None:
            raise ValueError("Status must not be null")
        return value

    @field_validator("phone")
    @classmethod
    def _validate_phone(cls, value: str | None) -> str | None:
        return _clean_phone(value)


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    phone: str | None
    status: str
    created_at: datetime
