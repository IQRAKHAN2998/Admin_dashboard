from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

MAX_STOCK = 1_000_000


def _clean_required_text(value: str, label: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError(f"{label} must not be blank")
    return value


class ProductCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    # Money: exact decimal with at most 2 places, never float
    price: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    stock: int = Field(default=0, ge=0, le=MAX_STOCK)
    category: str = Field(min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        return _clean_required_text(value, "Name")

    @field_validator("category")
    @classmethod
    def _validate_category(cls, value: str) -> str:
        return _clean_required_text(value, "Category")

    @field_validator("description")
    @classmethod
    def _validate_description(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return value.strip()


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    price: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    stock: int | None = Field(default=None, ge=0, le=MAX_STOCK)
    category: str | None = Field(default=None, min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("Name must not be null")
        return _clean_required_text(value, "Name")

    @field_validator("category")
    @classmethod
    def _validate_category(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("Category must not be null")
        return _clean_required_text(value, "Category")

    @field_validator("price", "stock")
    @classmethod
    def _not_null(cls, value: object) -> object:
        if value is None:
            raise ValueError("Must not be null")
        return value

    @field_validator("description")
    @classmethod
    def _validate_description(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return value.strip()


class ProductRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    price: Decimal
    stock: int
    category: str
    created_at: datetime


class ProductSaleRead(BaseModel):
    """One order line for a product: the approved sales-history fields only."""

    order_id: int
    order_date: datetime
    order_status: str
    customer_name: str
    quantity: int
    unit_price: Decimal
    subtotal: Decimal
