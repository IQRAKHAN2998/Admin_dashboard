from datetime import UTC, datetime, timedelta
from typing import Any

import bcrypt
import jwt

from app.core.config import get_settings

# HS256 is fixed rather than configurable, which rules out algorithm-confusion attacks.
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_TYPE = "access"

# Cookie-based browser sessions. The access cookie is HttpOnly, so scripts cannot read it.
# The CSRF cookie is readable by the frontend, which echoes it in the X-CSRF-Token header
# on state-changing requests (double-submit check).
ACCESS_COOKIE_NAME = "access_token"
CSRF_COOKIE_NAME = "csrf_token"
CSRF_HEADER_NAME = "X-CSRF-Token"
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


class TokenError(Exception):
    """Raised when a token is malformed, expired, signed with the wrong key, or of the wrong type."""


def hash_password(password: str) -> str:
    """Return a bcrypt hash. Each call uses a fresh random salt."""
    hashed = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt())
    return hashed.decode("utf-8")


def verify_password(password: str, hashed_password: str) -> bool:
    """Check a plaintext password against a stored bcrypt hash. Never raises on bad input."""
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed_password.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(
    subject: str,
    role: str,
    expires_delta: timedelta | None = None,
    token_version: int = 0,
) -> str:
    """Create a signed JWT. `subject` is the admin id as a string.
    `token_version` must match the admin's current version when the token is used."""
    settings = get_settings()
    now = datetime.now(UTC)
    lifetime = expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    payload = {
        "sub": subject,
        "role": role,
        "type": ACCESS_TOKEN_TYPE,
        "tv": token_version,
        "iat": now,
        "exp": now + lifetime,
    }
    return jwt.encode(payload, settings.jwt_secret_key.get_secret_value(), algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    """Verify signature, expiry and token type. Raises TokenError on any failure."""
    settings = get_settings()
    try:
        payload: dict[str, Any] = jwt.decode(
            token,
            settings.jwt_secret_key.get_secret_value(),
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "iat", "exp"]},
        )
    except jwt.PyJWTError as exc:
        raise TokenError("Invalid or expired token") from exc

    if payload.get("type") != ACCESS_TOKEN_TYPE:
        raise TokenError("Invalid token type")
    return payload
