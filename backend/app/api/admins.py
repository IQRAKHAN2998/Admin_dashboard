from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.api.deps import DbSession, SuperAdmin
from app.api.pagination import PageQuery, page_response
from app.models import Admin, AdminRole
from app.schemas.admin import AdminCreate, AdminRead, AdminUpdate
from app.schemas.common import Page
from app.services import admin_service, auth_service
from app.services.auth_service import EmailAlreadyExistsError

router = APIRouter(prefix="/admins", tags=["admins"])


@router.get("", response_model=Page[AdminRead])
def list_admins(
    _: SuperAdmin,
    db: DbSession,
    page: PageQuery,
    search: Annotated[str | None, Query(max_length=200)] = None,
    role: AdminRole | None = None,
    is_active: bool | None = None,
) -> dict:
    """List admin accounts. Restricted to super admins."""
    items, total = admin_service.list_admins(db, search=search, role=role, is_active=is_active, page=page)
    return page_response(items, total, page, AdminRead)


@router.get("/{admin_id}", response_model=AdminRead)
def get_admin(admin_id: int, _: SuperAdmin, db: DbSession) -> Admin:
    """Read one admin account. Restricted to super admins."""
    return admin_service.get_admin(db, admin_id)


@router.patch("/{admin_id}", response_model=AdminRead)
def update_admin(admin_id: int, body: AdminUpdate, actor: SuperAdmin, db: DbSession) -> Admin:
    """Change an admin's name, role, or active status. Restricted to super admins."""
    return admin_service.update_admin(db, actor=actor, admin_id=admin_id, data=body)


@router.post("", response_model=AdminRead, status_code=status.HTTP_201_CREATED)
def create_admin_account(body: AdminCreate, _: SuperAdmin, db: DbSession) -> Admin:
    """Create an admin with any role. Restricted to super admins."""
    try:
        return auth_service.create_admin(db, body, body.role)
    except EmailAlreadyExistsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An admin with this email already exists",
        ) from exc
