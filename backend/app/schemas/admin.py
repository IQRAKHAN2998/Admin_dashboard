from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, field_validator

from app.models.enums import AdminRole

PASSWORD_MIN_LENGTH = 8
# bcrypt only uses the first 72 bytes, so longer passwords would silently be truncated.
PASSWORD_MAX_BYTES = 72
EMAIL_MAX_LENGTH = 255


def validate_password_strength(value: str) -> str:
    """Shared password policy for registration, admin creation, and password changes."""
    if len(value) < PASSWORD_MIN_LENGTH:
        raise ValueError(f"Password must be at least {PASSWORD_MIN_LENGTH} characters")
    if len(value.encode("utf-8")) > PASSWORD_MAX_BYTES:
        raise ValueError(f"Password must be at most {PASSWORD_MAX_BYTES} bytes")
    if not any(ch.isalpha() for ch in value) or not any(ch.isdigit() for ch in value):
        raise ValueError("Password must contain at least one letter and one digit")
    return value


class AdminCredentials(BaseModel):
    """Fields shared by every request that creates an admin account."""

    name: str
    email: EmailStr
    password: str

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name must not be blank")
        if len(value) > 100:
            raise ValueError("Name must be at most 100 characters")
        return value

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if len(value) > EMAIL_MAX_LENGTH:
            raise ValueError(f"Email must be at most {EMAIL_MAX_LENGTH} characters")
        return value

    @field_validator("password")
    @classmethod
    def _check_password_strength(cls, value: str) -> str:
        return validate_password_strength(value)


class AdminCreate(AdminCredentials):
    """Body for POST /admins (super admins only). Role defaults to the least-privileged value."""

    role: AdminRole = AdminRole.VIEWER


class AdminUpdate(BaseModel):
    """Partial update for PATCH /admins/{id} (super admins only). Only sent fields change."""

    name: str | None = None
    role: AdminRole | None = None
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("Name must not be null")
        value = value.strip()
        if not value:
            raise ValueError("Name must not be blank")
        if len(value) > 100:
            raise ValueError("Name must be at most 100 characters")
        return value

    @field_validator("role", "is_active")
    @classmethod
    def _not_null(cls, value: object) -> object:
        if value is None:
            raise ValueError("Must not be null")
        return value


class AdminRead(BaseModel):
    """Public view of an admin. Never includes hashed_password."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    role: str
    is_active: bool
    created_at: datetime
