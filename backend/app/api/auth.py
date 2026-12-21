import secrets

from fastapi import APIRouter, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import CurrentAdmin, DbSession, verify_csrf
from app.core.config import get_settings
from app.core.security import ACCESS_COOKIE_NAME, CSRF_COOKIE_NAME
from app.models import Admin
from app.schemas.admin import AdminRead
from app.schemas.auth import (
    CurrentAdminRead,
    LoginRequest,
    PasswordChangeRequest,
    ProfileUpdate,
    RegisterRequest,
    SessionResponse,
    TokenResponse,
)
from app.services import auth_service, settings_service
from app.services.auth_service import (
    AccountDisabledError,
    IncorrectPasswordError,
    InvalidCredentialsError,
    PasswordReuseError,
    RegistrationClosedError,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _cookies_are_secure() -> bool:
    """Secure cookies everywhere except local development, which runs over plain HTTP."""
    return get_settings().environment.strip().lower() != "development"


def _lifetime_seconds() -> int:
    return get_settings().access_token_expire_minutes * 60


def _set_csrf_cookie(response: Response, value: str, max_age: int) -> None:
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=value,
        max_age=max_age,
        path="/",
        httponly=False,  # the frontend reads it and echoes it in X-CSRF-Token
        secure=_cookies_are_secure(),
        samesite="lax",
    )


def _set_session_cookies(response: Response, access_token: str, max_age: int) -> None:
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=access_token,
        max_age=max_age,
        path="/",
        httponly=True,  # not readable by JavaScript
        secure=_cookies_are_secure(),
        samesite="lax",
    )
    # Rotate the CSRF token whenever the session changes.
    _set_csrf_cookie(response, secrets.token_urlsafe(32), max_age)


def _clear_session_cookies(response: Response) -> None:
    secure = _cookies_are_secure()
    response.delete_cookie(ACCESS_COOKIE_NAME, path="/", httponly=True, secure=secure, samesite="lax")
    response.delete_cookie(CSRF_COOKIE_NAME, path="/", httponly=False, secure=secure, samesite="lax")


def _authenticate(db: Session, body: LoginRequest) -> Admin:
    """Shared credential check for both login flows. Raises HTTPException on failure."""
    try:
        return auth_service.authenticate_admin(db, body.email, body.password)
    except InvalidCredentialsError as exc:
        # Same message whether the email is unknown or the password is wrong.
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except AccountDisabledError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is disabled",
        ) from exc


@router.get("/csrf", status_code=status.HTTP_204_NO_CONTENT)
def issue_csrf_token(request: Request, response: Response) -> None:
    """Set the CSRF cookie before a browser sign-in or write. Keeps an existing cookie unchanged."""
    if not request.cookies.get(CSRF_COOKIE_NAME):
        _set_csrf_cookie(response, secrets.token_urlsafe(32), _lifetime_seconds())


@router.post("/register", response_model=AdminRead, status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, db: DbSession) -> Admin:
    try:
        return auth_service.register_bootstrap_admin(db, body)
    except RegistrationClosedError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Registration is closed. Ask a super admin to create your account.",
        ) from exc


@router.post("/login", response_model=SessionResponse)
def login(body: LoginRequest, request: Request, db: DbSession, response: Response) -> SessionResponse:
    """Browser sign-in. The session token goes only into an HttpOnly cookie, never into the body.

    Login CSRF protection: X-CSRF-Token must match the csrf_token cookie. A forged cross-site
    request cannot read that cookie or set the header, so it is rejected before any credential
    check runs. The frontend fetches the cookie from GET /auth/csrf first.
    """
    verify_csrf(request)
    admin = _authenticate(db, body)
    token = auth_service.issue_access_token(admin)
    _set_session_cookies(response, token.access_token, token.expires_in)
    return SessionResponse(expires_in=token.expires_in)


@router.post("/token", response_model=TokenResponse)
def issue_token(body: LoginRequest, db: DbSession) -> TokenResponse:
    """Bearer sign-in for API clients (scripts, tools). Returns the token in the body and sets no cookies.

    Browsers must use /auth/login instead. A Bearer token is never attached automatically by a
    browser, so this endpoint is not subject to the CSRF check.
    """
    admin = _authenticate(db, body)
    return auth_service.issue_access_token(admin)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response) -> None:
    """End the cookie session. Needs no login, so an expired session can still log out."""
    _clear_session_cookies(response)


def _current_admin_view(db: Session, admin: Admin) -> CurrentAdminRead:
    """The caller's account plus the saved display timezone, read on each call so a change shows at once."""
    base = AdminRead.model_validate(admin)
    return CurrentAdminRead(
        **base.model_dump(),
        display_timezone=settings_service.read_settings(db).display_timezone,
    )


@router.get("/me", response_model=CurrentAdminRead)
def read_current_admin(admin: CurrentAdmin, db: DbSession) -> CurrentAdminRead:
    return _current_admin_view(db, admin)


@router.patch("/me", response_model=CurrentAdminRead)
def update_current_admin(body: ProfileUpdate, admin: CurrentAdmin, db: DbSession) -> CurrentAdminRead:
    """Change the caller's display name."""
    updated = auth_service.update_display_name(db, admin, body.name)
    return _current_admin_view(db, updated)


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    body: PasswordChangeRequest,
    admin: CurrentAdmin,
    db: DbSession,
    request: Request,
    response: Response,
) -> None:
    """Change the caller's password. Returns 400 if the current password is wrong or the new one is the same.

    Every other session is signed out, including bearer-token API clients, which must sign in again.
    A browser session that made this request stays signed in: its cookie is reissued.
    """
    try:
        auth_service.change_password(db, admin, body.current_password, body.new_password)
    except IncorrectPasswordError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        ) from exc
    except PasswordReuseError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from the current password",
        ) from exc
    # A cookie session keeps working: its cookie is replaced with one carrying the new token version.
    # A bearer-token request (Authorization header) gets no new token, so that client must sign in again.
    if request.headers.get("authorization") is None:
        token = auth_service.issue_access_token(admin)
        _set_session_cookies(response, token.access_token, token.expires_in)
