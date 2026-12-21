from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, Index, String, Text, false
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import NotificationType, enum_check_sql
from app.models.mixins import CreatedAtMixin

if TYPE_CHECKING:
    from app.models.admin import Admin


class Notification(CreatedAtMixin, Base):
    """Alert addressed to one admin. Their unread items are found by (admin_id, is_read, created_at)."""

    __tablename__ = "notifications"
    __table_args__ = (
        Index("ix_notifications_admin_id_is_read_created_at", "admin_id", "is_read", "created_at"),
        CheckConstraint(enum_check_sql("type", NotificationType), name="type_valid"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    admin_id: Mapped[int] = mapped_column(ForeignKey("admins.id", ondelete="CASCADE"))
    type: Mapped[str] = mapped_column(
        String(32),
        default=NotificationType.GENERAL.value,
        server_default=NotificationType.GENERAL.value,
    )
    title: Mapped[str] = mapped_column(String(200))
    message: Mapped[str] = mapped_column(Text)
    # Where the notification points, for example /dashboard/orders/12. Optional.
    link: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_read: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=false(),
    )

    admin: Mapped["Admin"] = relationship(back_populates="notifications")

    def __repr__(self) -> str:
        return f"<Notification id={self.id} admin_id={self.admin_id} type={self.type!r} is_read={self.is_read}>"
