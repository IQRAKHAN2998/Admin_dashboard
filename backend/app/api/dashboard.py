from fastapi import APIRouter

from app.api.deps import CurrentAdmin, DbSession
from app.schemas.dashboard import DashboardSummary
from app.services import dashboard_service

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary", response_model=DashboardSummary)
def get_dashboard_summary(admin: CurrentAdmin, db: DbSession) -> DashboardSummary:
    """Overview figures for the dashboard. Read-only, so every active admin role may call it.
    Unread notifications and the notification list cover the calling admin only."""
    return dashboard_service.get_summary(db, admin_id=admin.id)
