from datetime import date

from fastapi import APIRouter

from app.api.deps import CurrentAdmin, DbSession
from app.schemas.analytics import AnalyticsReport, Grouping
from app.services import analytics_service

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/report", response_model=AnalyticsReport)
def get_analytics_report(
    _: CurrentAdmin,
    db: DbSession,
    date_from: date | None = None,
    date_to: date | None = None,
    grouping: Grouping = "day",
) -> AnalyticsReport:
    """Sales analytics for an inclusive Asia/Karachi date range.
    Read-only, so every active admin role (super admin, admin, viewer) may call it.
    Defaults: the last 30 Asia/Karachi days, ending today."""
    return analytics_service.build_report(db, date_from=date_from, date_to=date_to, grouping=grouping)
