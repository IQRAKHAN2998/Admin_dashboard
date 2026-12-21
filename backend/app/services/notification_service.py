from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.models import Admin, Notification
from app.models.enums import NotificationType
from app.schemas.notification import NotificationCreate
from app.services.errors import NotFoundError
from app.services.pagination import PageParams, paginate


def create_notification(db: Session, data: NotificationCreate) -> Notification:
    if db.get(Admin, data.admin_id) is None:
        raise NotFoundError("Recipient admin not found")
    notification = Notification(
        admin_id=data.admin_id,
        type=NotificationType.GENERAL.value,
        title=data.title,
        message=data.message,
        is_read=False,
    )
    db.add(notification)
    db.commit()
    db.refresh(notification)
    return notification


def list_notifications(
    db: Session,
    *,
    admin_id: int,
    is_read: bool | None,
    kind: NotificationType | None = None,
    page: PageParams,
) -> tuple[list[Notification], int]:
    statement = (
        select(Notification)
        .where(Notification.admin_id == admin_id)
        .order_by(Notification.id.desc())
    )
    if is_read is not None:
        statement = statement.where(Notification.is_read == is_read)
    if kind is not None:
        statement = statement.where(Notification.type == kind.value)
    return paginate(db, statement, page)


def unread_count(db: Session, *, admin_id: int) -> int:
    """Unread notifications for one admin. Uses the same rule as the unread list, so the two always agree."""
    return db.scalar(
        select(func.count(Notification.id)).where(
            Notification.admin_id == admin_id,
            Notification.is_read.is_(False),
        )
    ) or 0


def mark_all_read(db: Session, *, admin_id: int) -> int:
    """Mark every unread notification for this admin as read. Returns how many changed."""
    result = db.execute(
        update(Notification)
        .where(Notification.admin_id == admin_id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
    return result.rowcount or 0


def mark_notification_read(db: Session, *, admin_id: int, notification_id: int) -> Notification:
    # Looked up by owner too, so other admins get 404 and cannot tell the notification exists.
    notification = db.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.admin_id == admin_id,
        )
    )
    if notification is None:
        raise NotFoundError("Notification not found")
    if not notification.is_read:
        notification.is_read = True
        db.commit()
        db.refresh(notification)
    return notification
