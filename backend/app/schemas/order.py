from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import OrderStatus, PaymentMethod, TransactionStatus

# Statuses a payment can be recorded with. Refunds are not supported yet.
RECORDABLE_TRANSACTION_STATUSES = {
    TransactionStatus.PENDING,
    TransactionStatus.SUCCEEDED,
    TransactionStatus.FAILED,
}


class OrderItemCreate(BaseModel):
    product_id: int = Field(gt=0)
    quantity: int = Field(ge=1, le=1000)


class OrderCreate(BaseModel):
    user_id: int = Field(gt=0)
    items: list[OrderItemCreate] = Field(min_length=1, max_length=50)

    @field_validator("items")
    @classmethod
    def _no_duplicate_products(cls, items: list[OrderItemCreate]) -> list[OrderItemCreate]:
        product_ids = [item.product_id for item in items]
        if len(product_ids) != len(set(product_ids)):
            raise ValueError("Each product may appear only once. Use a larger quantity instead.")
        return items


class OrderStatusUpdate(BaseModel):
    status: OrderStatus


class OrderItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    order_id: int
    product_id: int
    quantity: int
    unit_price: Decimal
    subtotal: Decimal


class OrderRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    total_amount: Decimal
    status: str
    created_at: datetime
    items: list[OrderItemRead]
    customer_name: str
    paid_amount: Decimal
    balance_due: Decimal
    allowed_transitions: list[OrderStatus]


class TransactionCreate(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    payment_method: PaymentMethod
    status: TransactionStatus = TransactionStatus.PENDING

    @field_validator("status")
    @classmethod
    def _recordable_status(cls, value: TransactionStatus) -> TransactionStatus:
        if value not in RECORDABLE_TRANSACTION_STATUSES:
            raise ValueError("Only pending, succeeded, or failed payments can be recorded")
        return value


class TransactionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    order_id: int
    amount: Decimal
    payment_method: str
    status: str
    created_at: datetime


class OrderPreviewRequest(BaseModel):
    """Items to price. Nothing is reserved or saved."""

    items: list[OrderItemCreate] = Field(min_length=1, max_length=50)

    @field_validator("items")
    @classmethod
    def _no_duplicate_products(cls, items: list[OrderItemCreate]) -> list[OrderItemCreate]:
        product_ids = [item.product_id for item in items]
        if len(product_ids) != len(set(product_ids)):
            raise ValueError("Each product may appear only once. Use a larger quantity instead.")
        return items


class OrderPreviewLine(BaseModel):
    product_id: int
    product_name: str
    quantity: int
    unit_price: Decimal
    subtotal: Decimal
    stock_available: int
    sufficient_stock: bool


class OrderPreviewRead(BaseModel):
    lines: list[OrderPreviewLine]
    total_amount: Decimal
    can_place: bool
    stock_warnings: list[str]
