"""Super-admin management of admin accounts: list, read, and update.

Rules enforced here:
- A super admin cannot demote or deactivate their own account.
- The acting super admin must still be an active super admin when a change is applied.
  Their access may have been revoked by a request that committed after they were
  authenticated, so the check reads the database state after the locks are taken.
- At least one active super admin must remain.

Concurrency: every update first locks all active super admin rows (FOR UPDATE, ordered by id),
then the target row. Competing updates therefore run one after another on PostgreSQL, and the
checks read the state left by whichever update committed first.
"""
from typing import NoReturn

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import Admin, AdminRole
from app.schemas.admin import AdminUpdate
from app.services.errors import ConflictError, NotFoundError
from app.services.pagination import PageParams, paginate

SUPER_ADMIN = AdminRole.SUPER_ADMIN.value

SELF_DEMOTION_MESSAGE = "You cannot change your own role"
SELF_DEACTIVATION_MESSAGE = "You cannot deactivate your own account"
LAST_SUPER_ADMIN_MESSAGE = "At least one active super admin must remain"
ACTOR_REVOKED_MESSAGE = "Your super admin access has changed. Refresh and try again."


def list_admins(
    db: Session,
    *,
    search: str | None,
    role: AdminRole | None,
    is_active: bool | None,
    page: PageParams,
) -> tuple[list[Admin], int]:
    statement = select(Admin).order_by(Admin.id)
    if search:
        statement = statement.where(
            or_(
                Admin.name.icontains(search, autoescape=True),
                Admin.email.icontains(search, autoescape=True),
            )
        )
    if role is not None:
        statement = statement.where(Admin.role == role.value)
    if is_active is not None:
        statement = statement.where(Admin.is_active.is_(is_active))
    return paginate(db, statement, page)


def get_admin(db: Session, admin_id: int) -> Admin:
    admin = db.get(Admin, admin_id)
    if admin is None:
        raise NotFoundError("Admin not found")
    return admin


def _reject(db: Session, message: str) -> NoReturn:
    """Release any locks taken so far, then report the conflict."""
    db.rollback()
    raise ConflictError(message)


def _lock_active_super_admins(db: Session) -> list[Admin]:
    # populate_existing makes the rows reflect the committed state after the lock is granted.
    statement = (
        select(Admin)
        .where(Admin.role == SUPER_ADMIN, Admin.is_active.is_(True))
        .order_by(Admin.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    return list(db.scalars(statement).all())


def update_admin(db: Session, *, actor: Admin, admin_id: int, data: AdminUpdate) -> Admin:
    changes = data.model_dump(exclude_unset=True)

    active_super_admins = _lock_active_super_admins(db)
    target = db.scalar(
        select(Admin)
        .where(Admin.id == admin_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if target is None:
        db.rollback()
        raise NotFoundError("Admin not found")

    if actor.id not in {admin.id for admin in active_super_admins}:
        _reject(db, ACTOR_REVOKED_MESSAGE)

    if target.id == actor.id:
        if changes.get("role", AdminRole.SUPER_ADMIN) != AdminRole.SUPER_ADMIN:
            _reject(db, SELF_DEMOTION_MESSAGE)
        if changes.get("is_active", True) is False:
            _reject(db, SELF_DEACTIVATION_MESSAGE)

    new_role = changes["role"].value if "role" in changes else target.role
    new_is_active = changes.get("is_active", target.is_active)
    was_active_super = target.role == SUPER_ADMIN and target.is_active
    stays_active_super = new_role == SUPER_ADMIN and new_is_active
    if was_active_super and not stays_active_super:
        remaining = [admin for admin in active_super_admins if admin.id != target.id]
        # Defensive: the actor check above already guarantees a super admin other than the
        # target remains, so this branch should not be reachable. It stays as a backstop.
        if not remaining:
            _reject(db, LAST_SUPER_ADMIN_MESSAGE)

    if "name" in changes:
        target.name = changes["name"]
    if "role" in changes:
        target.role = changes["role"].value
    if "is_active" in changes:
        target.is_active = changes["is_active"]

    db.commit()
    db.refresh(target)
    return target
