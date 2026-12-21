from functools import lru_cache

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import create_access_token, hash_password, verify_password
from app.models import Admin, AdminRole
from app.schemas.admin import PASSWORD_MAX_BYTES, AdminCredentials
from app.schemas.auth import TokenResponse


class AuthServiceError(Exception):
    """Base class for business-rule failures. The API layer maps these to HTTP codes."""


class InvalidCredentialsError(AuthServiceError):
    pass


class AccountDisabledError(AuthServiceError):
    pass


class RegistrationClosedError(AuthServiceError):
    pass


class EmailAlreadyExistsError(AuthServiceError):
    pass


class IncorrectPasswordError(AuthServiceError):
    pass


class PasswordReuseError(AuthServiceError):
    pass


def count_admins(db: Session) -> int:
    return db.scalar(select(func.count(Admin.id))) or 0


def get_admin_by_email(db: Session, email: str) -> Admin | None:
    return db.scalar(select(Admin).where(Admin.email == email.strip().lower()))


def create_admin(db: Session, data: AdminCredentials, role: AdminRole) -> Admin:
    """Insert an admin with a hashed password. Raises EmailAlreadyExistsError on duplicates."""
    if get_admin_by_email(db, data.email) is not None:
        raise EmailAlreadyExistsError(data.email)

    admin = Admin(
        name=data.name,
        email=data.email,
        hashed_password=hash_password(data.password),
        role=role.value,
        is_active=True,
    )
    db.add(admin)
    try:
        db.commit()
    except IntegrityError as exc:
        # Another request inserted the same email between our check and our insert.
        db.rollback()
        raise EmailAlreadyExistsError(data.email) from exc
    db.refresh(admin)
    return admin


def register_bootstrap_admin(db: Session, data: AdminCredentials) -> Admin:
    """Create the first super admin. Once any admin exists, self-registration is closed.

    Further accounts are created by a super admin through POST /admins.
    """
    if count_admins(db) > 0:
        raise RegistrationClosedError()
    return create_admin(db, data, AdminRole.SUPER_ADMIN)


@lru_cache(maxsize=1)
def _dummy_password_hash() -> str:
    """Hash used when the email is unknown, so login takes about as long either way."""
    return hash_password("timing-equalizer-not-a-real-password")


def authenticate_admin(db: Session, email: str, password: str) -> Admin:
    admin = get_admin_by_email(db, email)
    if admin is None:
        verify_password(password, _dummy_password_hash())
        raise InvalidCredentialsError()

    if not verify_password(password, admin.hashed_password):
        raise InvalidCredentialsError()

    # Checked only after the password is correct, so a disabled account is not revealed to guessers.
    if not admin.is_active:
        raise AccountDisabledError()
    return admin


def issue_access_token(admin: Admin) -> TokenResponse:
    settings = get_settings()
    token = create_access_token(subject=str(admin.id), role=admin.role, token_version=admin.token_version)
    return TokenResponse(
        access_token=token,
        expires_in=settings.access_token_expire_minutes * 60,
    )


def update_display_name(db: Session, admin: Admin, name: str) -> Admin:
    """Change the caller's own display name. The name is validated by the schema."""
    admin.name = name
    db.commit()
    db.refresh(admin)
    return admin


def change_password(db: Session, admin: Admin, current_password: str, new_password: str) -> None:
    """Replace the caller's password after checking the current one.

    The new password must differ from the current one. The token version is bumped, so every
    session issued before this change is rejected. The caller decides whether to reissue their own session.
    """
    # Passwords over the bcrypt limit can never match a stored hash, so they are rejected up front.
    current_is_correct = len(current_password.encode("utf-8")) <= PASSWORD_MAX_BYTES and verify_password(
        current_password, admin.hashed_password
    )
    if not current_is_correct:
        raise IncorrectPasswordError()
    if verify_password(new_password, admin.hashed_password):
        raise PasswordReuseError()

    admin.hashed_password = hash_password(new_password)
    # Bumping the version invalidates every token issued before this change, on every session.
    admin.token_version += 1
    db.commit()
