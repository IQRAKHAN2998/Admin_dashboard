from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

Grouping = Literal["day", "week", "month"]


class AnalyticsTotals(BaseModel):
    """Totals for the requested range. Revenue is the sum of successful payments on non-cancelled orders."""

    revenue: Decimal
    successful_payments: int
    orders_placed: int
    cancelled_orders: int


class RevenuePeriodRead(BaseModel):
    """One calendar period (day, week starting Monday, or month). Periods with no payments are included as zero."""

    period_start: date
    revenue: Decimal
    successful_payments: int


class TopProductRead(BaseModel):
    product_id: int
    product_name: str
    quantity: int
    revenue: Decimal


class OrderStatusCountRead(BaseModel):
    status: str
    count: int


class CustomerSplitRead(BaseModel):
    """Customers with at least one non-cancelled order in the range.
    New means their first non-cancelled order is inside the range."""

    new_customers: int
    returning_customers: int


class AnalyticsReport(BaseModel):
    timezone: str
    date_from: date
    date_to: date
    grouping: Grouping
    totals: AnalyticsTotals
    revenue_over_time: list[RevenuePeriodRead]
    top_products_by_revenue: list[TopProductRead]
    top_products_by_quantity: list[TopProductRead]
    order_status: list[OrderStatusCountRead]
    customers: CustomerSplitRead
