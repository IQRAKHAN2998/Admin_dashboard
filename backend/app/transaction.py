from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, ForeignKey, Index, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import PaymentMethod, TransactionStatus, enum_check_sql
from app.models.mixins import CreatedAtMixin

if TYPE_CHECKING:
    from app.models.order import Order


class Transaction(CreatedAtMixin, Base):
    """A payment attempt or payment record belonging to one order."""

    __tablename__ = "transactions"
    __table_args__ = (
        CheckConstraint("amount >= 0", name="amount_non_negative"),
        CheckConstraint(enum_check_sql("payment_method", PaymentMethod), name="payment_method_valid"),
        CheckConstraint(enum_check_sql("status", TransactionStatus), name="status_valid"),
        Index("ix_transactions_status_created_at", "status", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(
        ForeignKey("orders.id", ondelete="RESTRICT"),
        index=True,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    payment_method: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(
        String(20),
        default=TransactionStatus.PENDING.value,
        server_default=TransactionStatus.PENDING.value,
    )

    order: Mapped["Order"] = relationship(back_populates="transactions")

    def __repr__(self) -> str:
        return f"<Transaction id={self.id} order_id={self.order_id} status={self.status!r}>"
