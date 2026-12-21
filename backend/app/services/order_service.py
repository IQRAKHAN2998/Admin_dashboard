from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from app.models import (
    Order,
    OrderItem,
    OrderStatus,
    Product,
    Transaction,
    TransactionStatus,
    User,
    UserStatus,
)
from app.schemas.order import (
    OrderCreate,
    OrderPreviewLine,
    OrderPreviewRead,
    OrderPreviewRequest,
    TransactionCreate,
)
from app.services import events, product_service, settings_service
from app.services.errors import ConflictError, FieldError, NotFoundError
from app.services.pagination import PageParams, paginate

CENT = Decimal("0.01")

ALLOWED_TRANSITIONS: dict[OrderStatus, frozenset[OrderStatus]] = {
    OrderStatus.PENDING: frozenset({OrderStatus.PAID, OrderStatus.CANCELLED}),
    OrderStatus.PAID: frozenset({OrderStatus.SHIPPED}),
    OrderStatus.SHIPPED: frozenset({OrderStatus.DELIVERED}),
    OrderStatus.DELIVERED: frozenset(),
    OrderStatus.CANCELLED: frozenset(),
}

# Payments that count toward the order total. Failed payments do not.
BALANCE_STATUSES = (TransactionStatus.PENDING.value, TransactionStatus.SUCCEEDED.value)


def _get_order_or_404(db: Session, order_id: int, *, for_update: bool = False) -> Order:
    # with_for_update locks the row on PostgreSQL so concurrent payments cannot overspend.
    order = db.get(Order, order_id, with_for_update=for_update)
    if order is None:
        raise NotFoundError("Order not found")
    return order


def _attach_read_fields(order: Order) -> None:
    """Set the response-only fields. Only succeeded payments reduce the balance due.
    Pending and failed payments do not. Requires items, transactions and user to be loaded."""
    total = Decimal(str(order.total_amount))
    paid = sum(
        (Decimal(str(t.amount)) for t in order.transactions if t.status == TransactionStatus.SUCCEEDED.value),
        Decimal("0.00"),
    ).quantize(CENT)
    order.paid_amount = paid
    order.balance_due = (total - paid).quantize(CENT)
    order.customer_name = order.user.name
    order.allowed_transitions = sorted(
        ALLOWED_TRANSITIONS[OrderStatus(order.status)], key=lambda status: status.value
    )


def get_order(db: Session, order_id: int) -> Order:
    order = db.scalar(
        select(Order)
        .where(Order.id == order_id)
        .options(
            selectinload(Order.items),
            selectinload(Order.transactions),
            selectinload(Order.user),
        )
    )
    if order is None:
        raise NotFoundError("Order not found")
    _attach_read_fields(order)
    return order


def _utc_day_start(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=UTC)


def list_orders(
    db: Session,
    *,
    status: OrderStatus | None,
    user_id: int | None,
    created_from: date | None = None,
    created_to: date | None = None,
    page: PageParams,
) -> tuple[list[Order], int]:
    """Newest orders first. created_from and created_to are inclusive UTC calendar dates."""
    if created_from is not None and created_to is not None and created_to < created_from:
        raise FieldError("created_to", "created_to must be on or after created_from")

    statement = (
        select(Order)
        .options(
            selectinload(Order.items),
            selectinload(Order.transactions),
            selectinload(Order.user),
        )
        .order_by(Order.id.desc())
    )
    if status is not None:
        statement = statement.where(Order.status == status.value)
    if user_id is not None:
        statement = statement.where(Order.user_id == user_id)
    if created_from is not None:
        statement = statement.where(Order.created_at >= _utc_day_start(created_from))
    # date.max has no next day, so it simply means no upper bound.
    if created_to is not None and created_to < date.max:
        statement = statement.where(Order.created_at < _utc_day_start(created_to + timedelta(days=1)))
    orders, total = paginate(db, statement, page)
    for order in orders:
        _attach_read_fields(order)
    return orders, total


def create_order(db: Session, data: OrderCreate) -> Order:
    """Create an order atomically: check the customer and stock, reserve stock, and snapshot prices."""
    user = db.get(User, data.user_id)
    if user is None:
        raise NotFoundError("User not found")
    if user.status != UserStatus.ACTIVE.value:
        raise ConflictError("User is not active")

    product_ids = [item.product_id for item in data.items]
    products = {
        product.id: product
        for product in db.scalars(select(Product).where(Product.id.in_(product_ids)))
    }
    missing = sorted(set(product_ids) - set(products))
    if missing:
        raise NotFoundError(f"Products not found: {', '.join(str(pid) for pid in missing)}")

    low_stock_hits: list[tuple[Product, int]] = []
    threshold = settings_service.low_stock_threshold(db)
    try:
        order = Order(user_id=user.id, total_amount=Decimal("0.00"), status=OrderStatus.PENDING.value)
        db.add(order)
        db.flush()

        total = Decimal("0.00")
        for item in data.items:
            product = products[item.product_id]

            # Single conditional UPDATE: succeeds only if enough stock is left, so two
            # concurrent orders cannot both take the last unit.
            reserved = db.execute(
                update(Product)
                .where(Product.id == product.id, Product.stock >= item.quantity)
                .values(stock=Product.stock - item.quantity)
            )
            if reserved.rowcount != 1:
                raise ConflictError(f"Insufficient stock for product {product.id}")

            # The row is locked by the UPDATE above until this transaction ends, so this value is exact.
            remaining = db.scalar(select(Product.stock).where(Product.id == product.id))
            if product_service.crosses_low_stock(remaining + item.quantity, remaining, threshold):
                low_stock_hits.append((product, remaining))

            unit_price = Decimal(str(product.price))
            subtotal = (unit_price * item.quantity).quantize(CENT)
            total += subtotal
            db.add(
                OrderItem(
                    order_id=order.id,
                    product_id=product.id,
                    quantity=item.quantity,
                    unit_price=unit_price,
                    subtotal=subtotal,
                )
            )

        order.total_amount = total.quantize(CENT)
        # Notifications are written in this transaction, so a failure above rolls them back too.
        if order.total_amount >= events.LARGE_ORDER_THRESHOLD:
            events.notify_large_order(db, order)
        for product, remaining in low_stock_hits:
            events.notify_low_stock(db, product, stock=remaining)
    except Exception:
        db.rollback()
        raise

    db.commit()
    return get_order(db, order.id)


def preview_order(db: Session, data: OrderPreviewRequest) -> OrderPreviewRead:
    """Price items and report stock problems. Reads only: nothing is reserved or saved."""
    product_ids = [item.product_id for item in data.items]
    products = {
        product.id: product
        for product in db.scalars(select(Product).where(Product.id.in_(product_ids)))
    }
    missing = sorted(set(product_ids) - set(products))
    if missing:
        raise NotFoundError(f"Products not found: {', '.join(str(pid) for pid in missing)}")

    lines: list[OrderPreviewLine] = []
    warnings: list[str] = []
    total = Decimal("0.00")
    for item in data.items:
        product = products[item.product_id]
        unit_price = Decimal(str(product.price))
        subtotal = (unit_price * item.quantity).quantize(CENT)
        total += subtotal
        sufficient = product.stock >= item.quantity
        if not sufficient:
            warnings.append(
                f"Only {product.stock} unit(s) of {product.name} in stock; {item.quantity} requested."
            )
        lines.append(
            OrderPreviewLine(
                product_id=product.id,
                product_name=product.name,
                quantity=item.quantity,
                unit_price=unit_price,
                subtotal=subtotal,
                stock_available=product.stock,
                sufficient_stock=sufficient,
            )
        )

    return OrderPreviewRead(
        lines=lines,
        total_amount=total.quantize(CENT),
        can_place=not warnings,
        stock_warnings=warnings,
    )


def _release_stock(db: Session, order: Order) -> None:
    for item in order.items:
        db.execute(
            update(Product)
            .where(Product.id == item.product_id)
            .values(stock=Product.stock + item.quantity)
        )


def update_order_status(db: Session, order_id: int, new_status: OrderStatus) -> Order:
    order = _get_order_or_404(db, order_id, for_update=True)
    current = OrderStatus(order.status)

    if new_status not in ALLOWED_TRANSITIONS[current]:
        raise ConflictError(f"Cannot change order status from {current.value} to {new_status.value}")

    if new_status == OrderStatus.CANCELLED:
        _release_stock(db, order)

    order.status = new_status.value
    db.commit()
    return get_order(db, order.id)


def record_transaction(db: Session, order_id: int, data: TransactionCreate) -> Transaction:
    order = _get_order_or_404(db, order_id, for_update=True)
    if OrderStatus(order.status) == OrderStatus.CANCELLED:
        raise ConflictError("Cannot record a payment on a cancelled order")

    if data.status != TransactionStatus.FAILED:
        reserved_amounts = db.scalars(
            select(Transaction.amount).where(
                Transaction.order_id == order.id,
                Transaction.status.in_(BALANCE_STATUSES),
            )
        ).all()
        already_committed = sum((Decimal(str(amount)) for amount in reserved_amounts), Decimal("0.00"))
        if already_committed + data.amount > Decimal(str(order.total_amount)):
            raise ConflictError("Payment exceeds the remaining order balance")

    transaction = Transaction(
        order_id=order.id,
        amount=data.amount,
        payment_method=data.payment_method.value,
        status=data.status.value,
    )
    db.add(transaction)
    if data.status == TransactionStatus.FAILED:
        db.flush()
        events.notify_failed_payment(db, order, transaction)
    db.commit()
    db.refresh(transaction)
    return transaction


def list_transactions(db: Session, order_id: int) -> list[Transaction]:
    order = _get_order_or_404(db, order_id)
    return list(
        db.scalars(
            select(Transaction).where(Transaction.order_id == order.id).order_by(Transaction.id)
        ).all()
    )
