from typing import Literal

from pydantic import BaseModel, EmailStr, field_validator

from app.schemas.admin import PASSWORD_MAX_BYTES, AdminCredentials, AdminRead, validate_password_strength
from app.schemas.settings import DisplayTimezone


class RegisterRequest(AdminCredentials):
    """Body for POST /auth/register. Only accepted while no admin exists."""


class CurrentAdminRead(AdminRead):
    """Body of GET and PATCH /auth/me: the caller's own account plus the system display timezone.

    The timezone is a system setting, not an admin field, so it lives here and not in AdminRead, which the admin
    list also uses. Only the caller's own record carries it.
    """

    display_timezone: DisplayTimezone


class LoginRequest(BaseModel):
    email: EmailStr
    password: str

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("password")
    @classmethod
    def _check_password_present(cls, value: str) -> str:
        if not value:
            raise ValueError("Password is required")
        if len(value.encode("utf-8")) > PASSWORD_MAX_BYTES:
            raise ValueError("Invalid email or password")
        return value


class TokenResponse(BaseModel):
    """Bearer token for API clients (POST /auth/token). Browsers never receive this in a response body."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int  # seconds


class SessionResponse(BaseModel):
    """Body of a browser login. The session token itself is only in the HttpOnly cookie."""

    expires_in: int  # seconds


class ProfileUpdate(BaseModel):
    """Body for PATCH /auth/me. Only the display name can be changed here."""

    name: str

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name must not be blank")
        if len(value) > 100:
            raise ValueError("Name must be at most 100 characters")
        return value


class PasswordChangeRequest(BaseModel):
    """Body for POST /auth/change-password. The current password is verified in the service."""

    current_password: str
    new_password: str

    @field_validator("current_password")
    @classmethod
    def _check_current_present(cls, value: str) -> str:
        if not value:
            raise ValueError("Current password is required")
        return value

    @field_validator("new_password")
    @classmethod
    def _check_new_password_strength(cls, value: str) -> str:
        return validate_password_strength(value)
