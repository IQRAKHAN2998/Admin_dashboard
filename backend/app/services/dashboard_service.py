from datetime import UTC, datetime, time

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models import Notification, Order, OrderStatus, Product, User, UserStatus
from app.schemas.dashboard import (
    DashboardCounts,
    DashboardSummary,
    LowStockProductRead,
    RecentOrderRead,
)
from app.schemas.notification import NotificationRead
from app.services import settings_service

RECENT_ORDER_LIMIT = 10
LIST_LIMIT = 5


def utc_start_of_today(now: datetime | None = None) -> datetime:
    """Midnight UTC at the start of the current day. Matches the UTC convention used by the orders API."""
    current = (now or datetime.now(UTC)).astimezone(UTC)
    return datetime.combine(current.date(), time.min, tzinfo=UTC)


def _count(db: Session, statement) -> int:
    return int(db.scalar(statement) or 0)


def get_summary(db: Session, *, admin_id: int, now: datetime | None = None) -> DashboardSummary:
    unread_for_admin = (
        Notification.admin_id == admin_id,
        Notification.is_read.is_(False),
    )
    threshold = settings_service.low_stock_threshold(db)

    counts = DashboardCounts(
        total_users=_count(db, select(func.count(User.id))),
        active_users=_count(
            db,
            select(func.count(User.id)).where(User.status == UserStatus.ACTIVE.value),
        ),
        total_products=_count(db, select(func.count(Product.id))),
        low_stock_products=_count(
            db,
            select(func.count(Product.id)).where(Product.stock <= threshold),
        ),
        orders_today=_count(
            db,
            select(func.count(Order.id)).where(Order.created_at >= utc_start_of_today(now)),
        ),
        pending_orders=_count(
            db,
            select(func.count(Order.id)).where(Order.status == OrderStatus.PENDING.value),
        ),
        unread_notifications=_count(
            db,
            select(func.count(Notification.id)).where(*unread_for_admin),
        ),
    )

    orders = db.scalars(
        select(Order)
        .options(selectinload(Order.user))
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(RECENT_ORDER_LIMIT)
    ).all()
    recent_orders = [
        RecentOrderRead(
            id=order.id,
            customer_name=order.user.name,
            total_amount=order.total_amount,
            status=order.status,
            created_at=order.created_at,
        )
        for order in orders
    ]

    low_stock = db.scalars(
        select(Product)
        .where(Product.stock <= threshold)
        .order_by(Product.stock, Product.id)
        .limit(LIST_LIMIT)
    ).all()
    low_stock_products = [
        LowStockProductRead(id=product.id, name=product.name, category=product.category, stock=product.stock)
        for product in low_stock
    ]

    notifications = db.scalars(
        select(Notification)
        .where(*unread_for_admin)
        .order_by(Notification.id.desc())
        .limit(LIST_LIMIT)
    ).all()

    return DashboardSummary(
        counts=counts,
        recent_orders=recent_orders,
        low_stock_products=low_stock_products,
        recent_unread_notifications=[NotificationRead.model_validate(item) for item in notifications],
    )
