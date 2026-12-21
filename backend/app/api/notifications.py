from typing import Annotated

from fastapi import APIRouter, Query
from fastapi import status as http_status

from app.api.deps import CurrentAdmin, DbSession
from app.api.pagination import PageQuery, page_response
from app.api.permissions import WriteAdmin
from app.models import Notification
from app.models.enums import NotificationType
from app.schemas.common import Page
from app.schemas.notification import (
    MarkAllReadRead,
    NotificationCreate,
    NotificationRead,
    UnreadCountRead,
)
from app.services import notification_service

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=Page[NotificationRead])
def list_my_notifications(
    admin: CurrentAdmin,
    db: DbSession,
    page: PageQuery,
    is_read: Annotated[bool | None, Query()] = None,
    kind: Annotated[NotificationType | None, Query(alias="type")] = None,
) -> dict:
    """Notifications addressed to the calling admin only. Filter by read state and by type."""
    items, total = notification_service.list_notifications(
        db, admin_id=admin.id, is_read=is_read, kind=kind, page=page
    )
    return page_response(items, total, page, NotificationRead)


@router.get("/unread-count", response_model=UnreadCountRead)
def get_unread_count(admin: CurrentAdmin, db: DbSession) -> dict:
    """How many of the calling admin's notifications are unread. Polled by the topbar bell."""
    return {"unread": notification_service.unread_count(db, admin_id=admin.id)}


@router.post("/read-all", response_model=MarkAllReadRead)
def mark_all_notifications_read(admin: CurrentAdmin, db: DbSession) -> dict:
    """Mark all of the calling admin's notifications as read."""
    return {"updated": notification_service.mark_all_read(db, admin_id=admin.id)}


@router.patch("/{notification_id}/read", response_model=NotificationRead)
def mark_notification_read(notification_id: int, admin: CurrentAdmin, db: DbSession) -> Notification:
    return notification_service.mark_notification_read(db, admin_id=admin.id, notification_id=notification_id)


@router.post("", response_model=NotificationRead, status_code=http_status.HTTP_201_CREATED)
def create_notification(body: NotificationCreate, _: WriteAdmin, db: DbSession) -> Notification:
    return notification_service.create_notification(db, body)
