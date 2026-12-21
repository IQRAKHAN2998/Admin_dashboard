from datetime import UTC, date, datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.models import AdminRole, Order, OrderItem, Product, Transaction, User
from app.services import analytics_service
from app.services.errors import FieldError

REPORT_URL = "/analytics/report"
KARACHI = timezone(timedelta(hours=5))
NOW = datetime(2026, 12, 18, 10, 0, tzinfo=UTC)


def pkt(year: int, month: int, day: int, hour: int = 0, minute: int = 0) -> datetime:
    """An Asia/Karachi wall-clock time, converted to UTC for storage."""
    return datetime(year, month, day, hour, minute, tzinfo=KARACHI).astimezone(UTC)


def _user(db: Session, email: str) -> User:
    user = User(name=email.split("@")[0], email=email, status="active")
    db.add(user)
    db.flush()
    return user


def _product(db: Session, name: str, price: str) -> Product:
    product = Product(name=name, description=None, price=Decimal(price), stock=100, category="Mugs")
    db.add(product)
    db.flush()
    return product


def _order(
    db: Session,
    user: User,
    placed_at: datetime,
    status: str = "paid",
    lines: tuple = (),
    payments: tuple = (),
) -> Order:
    """lines: (product, quantity, unit_price). payments: (amount, status, recorded_at)."""
    total = sum((Decimal(unit) * qty for _, qty, unit in lines), Decimal("0.00"))
    order = Order(user_id=user.id, total_amount=total, status=status, created_at=placed_at)
    db.add(order)
    db.flush()
    for product, qty, unit in lines:
        unit_price = Decimal(unit)
        db.add(
            OrderItem(
                order_id=order.id,
                product_id=product.id,
                quantity=qty,
                unit_price=unit_price,
                subtotal=unit_price * qty,
            )
        )
    for amount, payment_status, recorded_at in payments:
        db.add(
            Transaction(
                order_id=order.id,
                amount=Decimal(amount),
                payment_method="card",
                status=payment_status,
                created_at=recorded_at,
            )
        )
    db.flush()
    return order


def _report(session_factory: sessionmaker[Session], **kwargs):
    with session_factory() as db:
        return analytics_service.build_report(db, **kwargs)


# --- Revenue totals -------------------------------------------------------------------------------


def test_revenue_is_the_exact_sum_of_successful_payments_only(session_factory) -> None:
    with session_factory() as db:
        buyer = _user(db, "buyer@example.com")
        mug = _product(db, "Mug", "10.10")
        _order(
            db,
            buyer,
            pkt(2026, 12, 10, 12),
            lines=((mug, 1, "10.10"),),
            payments=(
                ("10.10", "succeeded", pkt(2026, 12, 10, 12)),
                ("0.20", "succeeded", pkt(2026, 12, 10, 13)),
                ("5.00", "pending", pkt(2026, 12, 10, 14)),
                ("3.00", "failed", pkt(2026, 12, 10, 15)),
                ("7.00", "refunded", pkt(2026, 12, 10, 16)),
            ),
        )
        db.commit()

    report = _report(session_factory, date_from=date(2026, 12, 10), date_to=date(2026, 12, 10))

    assert report.totals.revenue == Decimal("10.30")
    assert report.totals.successful_payments == 2
    assert sum(period.revenue for period in report.revenue_over_time) == Decimal("10.30")


def test_successful_payments_on_cancelled_orders_are_excluded(session_factory) -> None:
    with session_factory() as db:
        buyer = _user(db, "cancelled@example.com")
        mug = _product(db, "Mug", "4.00")
        _order(
            db,
            buyer,
            pkt(2026, 12, 10, 9),
            status="cancelled",
            lines=((mug, 1, "4.00"),),
            payments=(("4.00", "succeeded", pkt(2026, 12, 10, 9)),),
        )
        db.commit()

    report = _report(session_factory, date_from=date(2026, 12, 10), date_to=date(2026, 12, 10))

    assert report.totals.revenue == Decimal("0.00")
    assert report.totals.successful_payments == 0
    assert report.totals.orders_placed == 1
    assert report.totals.cancelled_orders == 1


# --- Asia/Karachi dates and range boundaries ------------------------------------------------------


def test_a_payment_is_grouped_on_its_karachi_day_not_its_utc_day(session_factory) -> None:
    with session_factory() as db:
        buyer = _user(db, "tz@example.com")
        mug = _product(db, "Mug", "1.00")
        # 18:30 UTC on 10 Dec is 23:30 on 10 Dec in Karachi.
        # 19:30 UTC on 10 Dec is 00:30 on 11 Dec in Karachi.
        _order(
            db,
            buyer,
            pkt(2026, 12, 10, 23, 30),
            lines=((mug, 1, "1.00"),),
            payments=(
                ("1.00", "succeeded", pkt(2026, 12, 10, 23, 30)),
                ("2.00", "succeeded", pkt(2026, 12, 11, 0, 30)),
            ),
        )
        db.commit()

    report = _report(session_factory, date_from=date(2026, 12, 10), date_to=date(2026, 12, 11))

    by_day = {period.period_start: period for period in report.revenue_over_time}
    assert by_day[date(2026, 12, 10)].revenue == Decimal("1.00")
    assert by_day[date(2026, 12, 11)].revenue == Decimal("2.00")


def test_range_starts_and_ends_at_karachi_midnight_inclusive(session_factory) -> None:
    with session_factory() as db:
        buyer = _user(db, "edges@example.com")
        mug = _product(db, "Mug", "1.00")
        _order(
            db,
            buyer,
            pkt(2026, 12, 10),
            lines=((mug, 1, "1.00"),),
            payments=(
                ("1.00", "succeeded", pkt(2026, 12, 9, 23, 59)),  # before the range: excluded
                ("2.00", "succeeded", pkt(2026, 12, 10, 0, 0)),  # first instant: included
                ("4.00", "succeeded", pkt(2026, 12, 10, 23, 59)),  # last minute: included
                ("8.00", "succeeded", pkt(2026, 12, 11, 0, 0)),  # next day: excluded
            ),
        )
        db.commit()

    report = _report(session_factory, date_from=date(2026, 12, 10), date_to=date(2026, 12, 10))

    assert report.totals.revenue == Decimal("6.00")
    assert report.totals.successful_payments == 2


# --- Grouping and zero-filled periods -------------------------------------------------------------


def test_daily_periods_are_zero_filled_across_the_range(session_factory) -> None:
    with session_factory() as db:
        buyer = _user(db, "daily@example.com")
        mug = _product(db, "Mug", "3.00")
        _order(
            db,
            buyer,
            pkt(2026, 12, 11, 12),
            lines=((mug, 1, "3.00"),),
            payments=(("3.00", "succeeded", pkt(2026, 12, 11, 12)),),
        )
        db.commit()

    report = _report(session_factory, date_from=date(2026, 12, 10), date_to=date(2026, 12, 12))

    assert [(p.period_start, p.revenue, p.successful_payments) for p in report.revenue_over_time] == [
        (date(2026, 12, 10), Decimal("0.00"), 0),
        (date(2026, 12, 11), Decimal("3.00"), 1),
        (date(2026, 12, 12), Decimal("0.00"), 0),
    ]


def test_weekly_periods_start_on_monday(session_factory) -> None:
    with session_factory() as db:
        buyer = _user(db, "weekly@example.com")
        mug = _product(db, "Mug", "1.00")
        _order(
            db,
            buyer,
            pkt(2026, 12, 7, 9),
            lines=((mug, 1, "1.00"),),
            payments=(
                ("1.00", "succeeded", pkt(2026, 12, 7, 9)),  # Monday
                ("2.00", "succeeded", pkt(2026, 12, 13, 20)),  # Sunday, same week
            ),
        )
        db.commit()

    report = _report(session_factory, date_from=date(2026, 12, 7), date_to=date(2026, 12, 13), grouping="week")

    assert len(report.revenue_over_time) == 1
    assert report.revenue_over_time[0].period_start == date(2026, 12, 7)
    assert report.revenue_over_time[0].revenue == Decimal("3.00")
    assert report.revenue_over_time[0].successful_payments == 2


def test_monthly_periods_are_zero_filled_by_calendar_month(session_factory) -> None:
    with session_factory() as db:
        buyer = _user(db, "monthly@example.com")
        mug = _product(db, "Mug", "5.00")
        _order(
            db,
            buyer,
            pkt(2026, 12, 2),
            lines=((mug, 1, "5.00"),),
            payments=(("5.00", "succeeded", pkt(2026, 12, 2)),),
        )
        db.commit()

    report = _report(session_factory, date_from=date(2026, 11, 1), date_to=date(2026, 12, 31), grouping="month")

    assert [(p.period_start, p.revenue) for p in report.revenue_over_time] == [
        (date(2026, 11, 1), Decimal("0.00")),
        (date(2026, 12, 1), Decimal("5.00")),
    ]


# --- Empty data -----------------------------------------------------------------------------------


def test_empty_database_gives_zero_totals_and_zero_filled_lists(session_factory) -> None:
    report = _report(session_factory, date_from=date(2026, 12, 1), date_to=date(2026, 12, 3))

    assert report.totals.revenue == Decimal("0.00")
    assert report.totals.successful_payments == 0
    assert report.totals.orders_placed == 0
    assert report.totals.cancelled_orders == 0
    assert len(report.revenue_over_time) == 3
    assert report.top_products_by_revenue == []
    assert report.top_products_by_quantity == []
    assert [item.count for item in report.order_status] == [0, 0, 0, 0, 0]
    assert report.customers.new_customers == 0
    assert report.customers.returning_customers == 0


# --- Top products ---------------------------------------------------------------------------------


def test_top_products_are_ranked_by_revenue_and_by_quantity_separately(session_factory) -> None:
    with session_factory() as db:
        buyer = _user(db, "products@example.com")
        cancelled_buyer = _user(db, "products-cancelled@example.com")
        a = _product(db, "Alpha", "2.50")
        b = _product(db, "Beta", "4.00")
        c = _product(db, "Gamma", "1.00")
        _order(db, buyer, pkt(2026, 12, 10, 10), lines=((a, 4, "2.50"), (b, 1, "4.00")))
        _order(db, buyer, pkt(2026, 12, 10, 11), lines=((c, 5, "1.00"),))
        # A cancelled order must not count toward product sales.
        _order(db, cancelled_buyer, pkt(2026, 12, 10, 12), status="cancelled", lines=((a, 100, "2.50"),))
        db.commit()

    report = _report(session_factory, date_from=date(2026, 12, 10), date_to=date(2026, 12, 10))

    assert [(p.product_name, p.revenue) for p in report.top_products_by_revenue] == [
        ("Alpha", Decimal("10.00")),
        ("Gamma", Decimal("5.00")),
        ("Beta", Decimal("4.00")),
    ]
    assert [(p.product_name, p.quantity) for p in report.top_products_by_quantity] == [
        ("Gamma", 5),
        ("Alpha", 4),
        ("Beta", 1),
    ]


# --- Order status and customers -------------------------------------------------------------------


def test_order_status_counts_include_every_status_and_cancelled_orders(session_factory) -> None:
    with session_factory() as db:
        buyer = _user(db, "status@example.com")
        mug = _product(db, "Mug", "1.00")
        _order(db, buyer, pkt(2026, 12, 10, 9), status="pending", lines=((mug, 1, "1.00"),))
        _order(db, buyer, pkt(2026, 12, 10, 10), status="paid", lines=((mug, 1, "1.00"),))
        _order(db, buyer, pkt(2026, 12, 10, 11), status="cancelled", lines=((mug, 1, "1.00"),))
        _order(db, buyer, pkt(2026, 12, 20, 11), status="delivered", lines=((mug, 1, "1.00"),))
        db.commit()

    report = _report(session_factory, date_from=date(2026, 12, 10), date_to=date(2026, 12, 10))

    counts = {item.status: item.count for item in report.order_status}
    assert counts == {"pending": 1, "paid": 1, "shipped": 0, "delivered": 0, "cancelled": 1}
    assert report.totals.orders_placed == 3
    assert report.totals.cancelled_orders == 1


def test_new_and_returning_customers_are_split_by_first_non_cancelled_order(session_factory) -> None:
    with session_factory() as db:
        mug = _product(db, "Mug", "1.00")
        returning = _user(db, "returning@example.com")
        new = _user(db, "new@example.com")
        late_starter = _user(db, "late@example.com")
        _order(db, returning, pkt(2026, 12, 1), lines=((mug, 1, "1.00"),))
        _order(db, returning, pkt(2026, 12, 6), lines=((mug, 1, "1.00"),))
        _order(db, new, pkt(2026, 12, 7), lines=((mug, 1, "1.00"),))
        # A cancelled first order does not make this customer returning.
        _order(db, late_starter, pkt(2026, 12, 1), status="cancelled", lines=((mug, 1, "1.00"),))
        _order(db, late_starter, pkt(2026, 12, 8), lines=((mug, 1, "1.00"),))
        db.commit()

    report = _report(session_factory, date_from=date(2026, 12, 5), date_to=date(2026, 12, 10))

    assert report.customers.new_customers == 2
    assert report.customers.returning_customers == 1


# --- Default range --------------------------------------------------------------------------------


def test_default_range_is_the_last_30_karachi_days_ending_today(session_factory) -> None:
    report = _report(session_factory, now=NOW)

    assert report.date_to == date(2026, 12, 18)
    assert report.date_from == date(2026, 11, 19)
    assert len(report.revenue_over_time) == 30


def test_default_end_date_uses_karachi_today_not_utc_today(session_factory) -> None:
    # 20:00 UTC on 18 Dec is 01:00 on 19 Dec in Karachi.
    report = _report(session_factory, now=datetime(2026, 12, 18, 20, 0, tzinfo=UTC))

    assert report.date_to == date(2026, 12, 19)


# --- Validation -----------------------------------------------------------------------------------


def test_date_to_before_date_from_is_rejected() -> None:
    with pytest.raises(FieldError) as error:
        analytics_service.resolve_range(date(2026, 12, 10), date(2026, 12, 9))

    assert error.value.field == "date_to"


def test_a_range_longer_than_366_days_is_rejected() -> None:
    with pytest.raises(FieldError):
        analytics_service.resolve_range(date(2025, 1, 1), date(2026, 1, 2))


def test_a_range_of_exactly_366_days_is_accepted() -> None:
    start, end = analytics_service.resolve_range(date(2025, 1, 1), date(2026, 1, 1))

    assert (end - start).days + 1 == 366


def test_report_endpoint_rejects_an_inverted_range(client, make_admin, auth_header) -> None:
    headers = auth_header(make_admin("inverted@example.com", role=AdminRole.VIEWER))

    response = client.get(REPORT_URL, params={"date_from": "2026-12-10", "date_to": "2026-12-09"}, headers=headers)

    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "date_to"


def test_report_endpoint_rejects_an_unknown_grouping(client, make_admin, auth_header) -> None:
    headers = auth_header(make_admin("grouping@example.com", role=AdminRole.VIEWER))

    response = client.get(REPORT_URL, params={"grouping": "quarter"}, headers=headers)

    assert response.status_code == 422


# --- API response and access ----------------------------------------------------------------------


def test_report_endpoint_returns_decimals_as_exact_strings(client, make_admin, auth_header, session_factory) -> None:
    with session_factory() as db:
        buyer = _user(db, "api@example.com")
        mug = _product(db, "Mug", "10.10")
        _order(
            db,
            buyer,
            pkt(2026, 12, 10, 12),
            lines=((mug, 1, "10.10"),),
            payments=(("10.10", "succeeded", pkt(2026, 12, 10, 12)),),
        )
        db.commit()
    headers = auth_header(make_admin("reader@example.com", role=AdminRole.ADMIN))

    body = client.get(
        REPORT_URL,
        params={"date_from": "2026-12-10", "date_to": "2026-12-10", "grouping": "day"},
        headers=headers,
    ).json()

    assert body["timezone"] == "Asia/Karachi"
    assert body["totals"]["revenue"] == "10.10"
    assert body["top_products_by_revenue"][0]["revenue"] == "10.10"


@pytest.mark.parametrize("role", [AdminRole.SUPER_ADMIN, AdminRole.ADMIN, AdminRole.VIEWER])
def test_every_active_role_can_read_the_report(client, make_admin, auth_header, role) -> None:
    headers = auth_header(make_admin(f"{role.value}-analytics@example.com", role=role))

    response = client.get(REPORT_URL, params={"date_from": "2026-12-01", "date_to": "2026-12-02"}, headers=headers)

    assert response.status_code == 200


def test_report_requires_authentication(client) -> None:
    assert client.get(REPORT_URL).status_code == 401


def test_inactive_admin_cannot_read_the_report(client, make_admin, auth_header) -> None:
    headers = auth_header(make_admin("inactive-analytics@example.com", role=AdminRole.VIEWER, is_active=False))

    assert client.get(REPORT_URL, headers=headers).status_code == 401
