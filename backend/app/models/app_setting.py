from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AppSetting(Base):
    """One system setting as a key and a text value. Typed and validated by settings_service."""

    __tablename__ = "app_settings"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Unique, so each setting has exactly one row. Rows are looked up by key, never by id.
    key: Mapped[str] = mapped_column(String(64), unique=True)
    value: Mapped[str] = mapped_column(String(255))

    def __repr__(self) -> str:
        return f"<AppSetting key={self.key!r} value={self.value!r}>"
