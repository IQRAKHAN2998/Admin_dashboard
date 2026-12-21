from fastapi import APIRouter

from app.api.deps import DbSession, SuperAdmin
from app.schemas.settings import SettingsRead, SettingsUpdate
from app.services import settings_service

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("", response_model=SettingsRead)
def read_settings(_: SuperAdmin, db: DbSession) -> SettingsRead:
    """System settings. Restricted to super admins: viewers and admins cannot read or change them."""
    return settings_service.read_settings(db)


@router.patch("", response_model=SettingsRead)
def update_settings(body: SettingsUpdate, _: SuperAdmin, db: DbSession) -> SettingsRead:
    """Change one or more system settings. Restricted to super admins."""
    return settings_service.update_settings(db, body)
