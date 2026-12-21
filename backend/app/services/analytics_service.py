"""Sales analytics for the admin dashboard (Step 13).

Rules agreed for this step:
- Revenue is the sum of successful payments on orders that are not cancelled.
  Pending, failed, and refunded payments are excluded.
- Days, weeks (starting Monday), and months are calendar periods in Asia/Karachi.
  Pakistan has used a fixed UTC+05:00 offset with no daylight saving time, so a fixed offset is exact.
- A date range is inclusive and is given as Asia/Karachi calendar dates.
- Top products by revenue sum the order-line subtotals of non-cancelled orders placed in the range.
  This is order value, not payment-recognised revenue. Top products by quantity use the same orders.
- Orders placed counts every order created in the range, whatever its status.
- Customer new/returning split uses non-cancelled orders only.
"""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta, timezone
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Order, OrderItem, OrderStatus, Product, Transaction, TransactionStatus
from app.schemas.analytics import (
    AnalyticsReport,
    AnalyticsTotals,
    CustomerSplitRead,
    Grouping,
    OrderStatusCountRead,
    RevenuePeriodRead,
    TopProductRead,
)
from app.services.errors import FieldError

REPORT_TIMEZONE = "Asia/Karachi"
REPORT_TZ = timezone(timedelta(hours=5), REPORT_TIMEZONE)
DEFAULT_RANGE_DAYS = 30
MAX_RANGE_DAYS = 366
TOP_PRODUCT_LIMIT = 10

CANCELLED = OrderStatus.CANCELLED.value
SUCCEEDED = TransactionStatus.SUCCEEDED.value
ZERO = Decimal("0.00")


@dataclass
class _ProductTotal:
    product_name: str
    quantity: int = 0
    revenue: Decimal = ZERO


def as_utc(value: datetime) -> datetime:
    """SQLite returns naive datetimes for timezone-aware columns. Values are stored in UTC, so naive means UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _as_datetime(value: datetime | str) -> datetime:
    return as_utc(datetime.fromisoformat(value) if isinstance(value, str) else value)


def local_date(value: datetime) -> date:
    """The Asia/Karachi calendar date of a stored UTC timestamp."""
    return as_utc(value).astimezone(REPORT_TZ).date()


def local_today(now: datetime | None = None) -> date:
    return as_utc(now or datetime.now(UTC)).astimezone(REPORT_TZ).date()


def resolve_range(date_from: date | None, date_to: date | None, *, now: datetime | None = None) -> tuple[date, date]:
    """Fill in default dates and check the range. Defaults: the last 30 Asia/Karachi days, ending today."""
    end = date_to if date_to is not None else local_today(now)
    start = date_from if date_from is not None else end - timedelta(days=DEFAULT_RANGE_DAYS - 1)
    if end < start:
        raise FieldError("date_to", "date_to must be on or after date_from")
    if (end - start).days + 1 > MAX_RANGE_DAYS:
        raise FieldError("date_to", f"The date range can be at most {MAX_RANGE_DAYS} days")
    return start, end


def _utc_bounds(start: date, end: date) -> tuple[datetime, datetime]:
    """UTC instants for the start of the first day (inclusive) and the start of the day after the last (exclusive)."""
    lower = datetime.combine(start, time.min, tzinfo=REPORT_TZ).astimezone(UTC)
    upper = datetime.combine(end + timedelta(days=1), time.min, tzinfo=REPORT_TZ).astimezone(UTC)
    return lower, upper


def period_start(day: date, grouping: Grouping) -> date:
    if grouping == "week":
        return day - timedelta(days=day.weekday())
    if grouping == "month":
        return day.replace(day=1)
    return day


def _all_periods(start: date, end: date, grouping: Grouping) -> list[date]:
    periods: list[date] = []
    current = period_start(start, grouping)
    last = period_start(end, grouping)
    while current <= last:
        periods.append(current)
        if grouping == "day":
            current += timedelta(days=1)
        elif grouping == "week":
            current += timedelta(days=7)
        else:
            current = (current.replace(day=28) + timedelta(days=4)).replace(day=1)
    return periods


def _successful_payments(db: Session, lower: datetime, upper: datetime) -> list[tuple[datetime, Decimal]]:
    rows = db.execute(
        select(Transaction.created_at, Transaction.amount)
        .join(Order, Transaction.order_id == Order.id)
        .where(
            Transaction.status == SUCCEEDED,
            Order.status != CANCELLED,
            Transaction.created_at >= lower,
            Transaction.created_at < upper,
        )
    ).all()
    return [(_as_datetime(created_at), Decimal(str(amount))) for created_at, amount in rows]


def _orders_placed_by_status(db: Session, lower: datetime, upper: datetime) -> dict[str, int]:
    rows = db.execute(
        select(Order.status, func.count(Order.id))
        .where(Order.created_at >= lower, Order.created_at < upper)
        .group_by(Order.status)
    ).all()
    return {status: int(count) for status, count in rows}


def _order_lines(db: Session, lower: datetime, upper: datetime) -> list[tuple[int, str, int, Decimal]]:
    rows = db.execute(
        select(OrderItem.product_id, Product.name, OrderItem.quantity, OrderItem.subtotal)
        .join(Order, OrderItem.order_id == Order.id)
        .join(Product, OrderItem.product_id == Product.id)
        .where(Order.status != CANCELLED, Order.created_at >= lower, Order.created_at < upper)
    ).all()
    return [(product_id, name, int(quantity), Decimal(str(subtotal))) for product_id, name, quantity, subtotal in rows]


def _customer_split(db: Session, lower: datetime, upper: datetime) -> CustomerSplitRead:
    customer_ids = list(
        db.scalars(
            select(Order.user_id)
            .where(Order.status != CANCELLED, Order.created_at >= lower, Order.created_at < upper)
            .distinct()
        ).all()
    )
    if not customer_ids:
        return CustomerSplitRead(new_customers=0, returning_customers=0)

    first_orders = dict(
        db.execute(
            select(Order.user_id, func.min(Order.created_at))
            .where(Order.status != CANCELLED, Order.user_id.in_(customer_ids))
            .group_by(Order.user_id)
        ).all()
    )
    new = sum(1 for customer_id in customer_ids if _as_datetime(first_orders[customer_id]) >= lower)
    return CustomerSplitRead(new_customers=new, returning_customers=len(customer_ids) - new)


def _top_products(lines: list[tuple[int, str, int, Decimal]]) -> tuple[list[TopProductRead], list[TopProductRead]]:
    totals: dict[int, _ProductTotal] = {}
    for product_id, name, quantity, subtotal in lines:
        entry = totals.setdefault(product_id, _ProductTotal(product_name=name))
        entry.quantity += quantity
        entry.revenue += subtotal

    products = [
        TopProductRead(product_id=product_id, product_name=entry.product_name, quantity=entry.quantity, revenue=entry.revenue)
        for product_id, entry in totals.items()
    ]
    by_revenue = sorted(products, key=lambda item: (-item.revenue, item.product_id))[:TOP_PRODUCT_LIMIT]
    by_quantity = sorted(products, key=lambda item: (-item.quantity, item.product_id))[:TOP_PRODUCT_LIMIT]
    return by_revenue, by_quantity


def build_report(
    db: Session,
    *,
    date_from: date | None = None,
    date_to: date | None = None,
    grouping: Grouping = "day",
    now: datetime | None = None,
) -> AnalyticsReport:
    start, end = resolve_range(date_from, date_to, now=now)
    lower, upper = _utc_bounds(start, end)

    payments = _successful_payments(db, lower, upper)
    revenue_total = sum((amount for _, amount in payments), ZERO)

    period_revenue: dict[date, Decimal] = {}
    period_counts: dict[date, int] = {}
    for created_at, amount in payments:
        key = period_start(local_date(created_at), grouping)
        period_revenue[key] = period_revenue.get(key, ZERO) + amount
        period_counts[key] = period_counts.get(key, 0) + 1
    revenue_over_time = [
        RevenuePeriodRead(
            period_start=period,
            revenue=period_revenue.get(period, ZERO),
            successful_payments=period_counts.get(period, 0),
        )
        for period in _all_periods(start, end, grouping)
    ]

    placed = _orders_placed_by_status(db, lower, upper)
    order_status = [OrderStatusCountRead(status=status.value, count=placed.get(status.value, 0)) for status in OrderStatus]

    top_by_revenue, top_by_quantity = _top_products(_order_lines(db, lower, upper))

    return AnalyticsReport(
        timezone=REPORT_TIMEZONE,
        date_from=start,
        date_to=end,
        grouping=grouping,
        totals=AnalyticsTotals(
            revenue=revenue_total,
            successful_payments=len(payments),
            orders_placed=sum(placed.values()),
            cancelled_orders=placed.get(CANCELLED, 0),
        ),
        revenue_over_time=revenue_over_time,
        top_products_by_revenue=top_by_revenue,
        top_products_by_quantity=top_by_quantity,
        order_status=order_status,
        customers=_customer_split(db, lower, upper),
    )
