"""ORM models. Importing this package registers every table on Base.metadata,
which is what Alembic autogenerate uses to detect schema changes."""

from app.models.admin import Admin
from app.models.app_setting import AppSetting
from app.models.enums import (
    AdminRole,
    OrderStatus,
    PaymentMethod,
    TransactionStatus,
    UserStatus,
)
from app.models.notification import Notification
from app.models.order import Order
from app.models.order_item import OrderItem
from app.models.product import Product
from app.models.transaction import Transaction
from app.models.user import User

__all__ = [
    "Admin",
    "AdminRole",
    "AppSetting",
    "Notification",
    "Order",
    "OrderItem",
    "OrderStatus",
    "PaymentMethod",
    "Product",
    "Transaction",
    "TransactionStatus",
    "User",
    "UserStatus",
]
