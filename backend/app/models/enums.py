from enum import StrEnum


class AdminRole(StrEnum):
    SUPER_ADMIN = "super_admin"
    ADMIN = "admin"
    VIEWER = "viewer"


class UserStatus(StrEnum):
    ACTIVE = "active"
    INACTIVE = "inactive"
    BLOCKED = "blocked"


class OrderStatus(StrEnum):
    PENDING = "pending"
    PAID = "paid"
    SHIPPED = "shipped"
    DELIVERED = "delivered"
    CANCELLED = "cancelled"


class TransactionStatus(StrEnum):
    PENDING = "pending"
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    REFUNDED = "refunded"


class PaymentMethod(StrEnum):
    CARD = "card"
    BANK_TRANSFER = "bank_transfer"
    CASH = "cash"
    WALLET = "wallet"


class NotificationType(StrEnum):
    GENERAL = "general"  # Sent by hand through POST /notifications
    LOW_STOCK = "low_stock"
    LARGE_ORDER = "large_order"
    FAILED_PAYMENT = "failed_payment"
    ACCOUNT_CHANGE = "account_change"


def enum_check_sql(column: str, enum_cls: type[StrEnum]) -> str:
    """Build a SQL CHECK expression, e.g. "status IN ('pending', 'paid')".

    Values come from the enum definitions above, never from user input.
    """
    values = ", ".join(f"'{member.value}'" for member in enum_cls)
    return f"{column} IN ({values})"
