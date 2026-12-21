from typing import TYPE_CHECKING

from sqlalchemy import Boolean, ForeignKey, Index, String, Text, false
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.mixins import CreatedAtMixin

if TYPE_CHECKING:
    from app.models.admin import Admin


class Notification(CreatedAtMixin, Base):
    """Alert addressed to one admin. Their unread items are found by (admin_id, is_read, created_at)."""

    __tablename__ = "notifications"
    __table_args__ = (
        Index("ix_notifications_admin_id_is_read_created_at", "admin_id", "is_read", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    admin_id: Mapped[int] = mapped_column(ForeignKey("admins.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(200))
    message: Mapped[str] = mapped_column(Text)
    is_read: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=false(),
    )

    admin: Mapped["Admin"] = relationship(back_populates="notifications")

    def __repr__(self) -> str:
        return f"<Notification id={self.id} admin_id={self.admin_id} is_read={self.is_read}>"
