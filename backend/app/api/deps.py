import secrets
from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import (
    ACCESS_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    CSRF_HEADER_NAME,
    SAFE_METHODS,
    TokenError,
    decode_access_token,
)
from app.db.session import get_db
from app.models import Admin, AdminRole

# auto_error=False so we return our own consistent 401 instead of FastAPI's default.
bearer_scheme = HTTPBearer(auto_error=False)

DbSession = Annotated[Session, Depends(get_db)]


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def _access_token(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None,
) -> tuple[str | None, bool]:
    """Return (token, from_cookie). An Authorization header takes precedence over the cookie."""
    if credentials is not None:
        return credentials.credentials, False
    return request.cookies.get(ACCESS_COOKIE_NAME) or None, True


def verify_csrf(request: Request) -> None:
    """Double-submit check: the X-CSRF-Token header must equal the csrf_token cookie."""
    cookie_value = request.cookies.get(CSRF_COOKIE_NAME)
    header_value = request.headers.get(CSRF_HEADER_NAME)
    if not cookie_value or not header_value:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="CSRF token missing or invalid")
    if not secrets.compare_digest(cookie_value.encode("utf-8"), header_value.encode("utf-8")):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="CSRF token missing or invalid")


def get_current_admin(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: DbSession,
) -> Admin:
    """Resolve the access token to an active admin.

    The token comes from the Authorization header or, for browsers, the HttpOnly cookie.
    The role and active flag are read from the database on every request,
    so changes take effect immediately even for tokens that have not expired.
    """
    token, from_cookie = _access_token(request, credentials)
    if not token:
        raise _unauthorized("Not authenticated")

    try:
        payload = decode_access_token(token)
    except TokenError as exc:
        raise _unauthorized("Invalid or expired token") from exc

    try:
        admin_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError) as exc:
        raise _unauthorized("Invalid or expired token") from exc

    # Browsers attach cookies automatically, so a cookie-authenticated write must also
    # prove it came from our frontend. Authorization headers are never attached
    # automatically by a browser, so they do not need this check.
    if from_cookie and request.method not in SAFE_METHODS:
        verify_csrf(request)

    admin = db.get(Admin, admin_id)
    if admin is None or not admin.is_active:
        raise _unauthorized("Invalid or expired token")
    # A password change bumps the admin's token version, which rejects every token issued before it.
    # Tokens issued before token versions existed carry no claim and count as version 0.
    if payload.get("tv", 0) != admin.token_version:
        raise _unauthorized("Invalid or expired token")
    return admin


CurrentAdmin = Annotated[Admin, Depends(get_current_admin)]


def require_roles(*allowed_roles: AdminRole) -> Callable[[CurrentAdmin], Admin]:
    """Build a dependency that allows only the listed roles. Returns 403 otherwise."""
    allowed_values = {role.value for role in allowed_roles}

    def dependency(admin: CurrentAdmin) -> Admin:
        if admin.role not in allowed_values:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )
        return admin

    return dependency


SuperAdmin = Annotated[Admin, Depends(require_roles(AdminRole.SUPER_ADMIN))]
