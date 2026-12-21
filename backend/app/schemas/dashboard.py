from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel

from app.schemas.notification import NotificationRead


class DashboardCounts(BaseModel):
    """Headline numbers. Notifications are counted for the calling admin only."""

    total_users: int
    active_users: int
    total_products: int
    low_stock_products: int
    orders_today: int
    pending_orders: int
    unread_notifications: int


class RecentOrderRead(BaseModel):
    id: int
    customer_name: str
    total_amount: Decimal
    status: str
    created_at: datetime


class LowStockProductRead(BaseModel):
    id: int
    name: str
    category: str
    stock: int


class DashboardSummary(BaseModel):
    counts: DashboardCounts
    recent_orders: list[RecentOrderRead]
    low_stock_products: list[LowStockProductRead]
    recent_unread_notifications: list[NotificationRead]
