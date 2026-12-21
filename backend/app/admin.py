from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, String, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import AdminRole, enum_check_sql
from app.models.mixins import CreatedAtMixin

if TYPE_CHECKING:
    from app.models.notification import Notification


class Admin(CreatedAtMixin, Base):
    """Dashboard operator account. Stores only a password hash, never the password."""

    __tablename__ = "admins"
    __table_args__ = (
        CheckConstraint(enum_check_sql("role", AdminRole), name="role_valid"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(255), unique=True)
    hashed_password: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(
        String(20),
        default=AdminRole.ADMIN.value,
        server_default=AdminRole.ADMIN.value,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default=true(),
    )

    # Deleting an admin also deletes their notifications.
    notifications: Mapped[list["Notification"]] = relationship(
        back_populates="admin",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    def __repr__(self) -> str:
        return f"<Admin id={self.id} email={self.email!r} role={self.role!r}>"
