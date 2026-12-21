from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Order, OrderItem, Product, User
from app.schemas.product import ProductCreate, ProductUpdate
from app.services import events, settings_service
from app.services.errors import ConflictError, NotFoundError
from app.services.pagination import PageParams, paginate

# Default low-stock threshold, used when no value is saved in settings. The live value is read with
# settings_service.low_stock_threshold(db), so changes made in Step 15 settings take effect immediately.
LOW_STOCK_THRESHOLD = settings_service.DEFAULT_LOW_STOCK_THRESHOLD


def crosses_low_stock(previous_stock: int, current_stock: int, threshold: int) -> bool:
    """True only when stock moves from above the threshold to the threshold or below.
    A product that stays low does not count again, so it does not notify repeatedly."""
    return previous_stock > threshold >= current_stock


def list_products(
    db: Session,
    *,
    search: str | None,
    category: str | None,
    low_stock: bool = False,
    page: PageParams,
) -> tuple[list[Product], int]:
    statement = select(Product).order_by(Product.id)
    if search:
        statement = statement.where(Product.name.icontains(search, autoescape=True))
    if category:
        statement = statement.where(Product.category == category.strip())
    if low_stock:
        statement = statement.where(Product.stock <= settings_service.low_stock_threshold(db))
    return paginate(db, statement, page)


def list_categories(db: Session) -> list[str]:
    """Every distinct product category, alphabetically."""
    return list(db.scalars(select(Product.category).distinct().order_by(Product.category)).all())


def get_product(db: Session, product_id: int) -> Product:
    product = db.get(Product, product_id)
    if product is None:
        raise NotFoundError("Product not found")
    return product


def create_product(db: Session, data: ProductCreate) -> Product:
    product = Product(
        name=data.name,
        description=data.description,
        price=data.price,
        stock=data.stock,
        category=data.category,
    )
    db.add(product)
    db.flush()
    if product.stock <= settings_service.low_stock_threshold(db):
        events.notify_low_stock(db, product, stock=product.stock)
    db.commit()
    db.refresh(product)
    return product


def update_product(db: Session, product_id: int, data: ProductUpdate) -> Product:
    product = get_product(db, product_id)
    previous_stock = product.stock
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(product, field, value)
    if crosses_low_stock(previous_stock, product.stock, settings_service.low_stock_threshold(db)):
        events.notify_low_stock(db, product, stock=product.stock)
    db.commit()
    db.refresh(product)
    return product


def delete_product(db: Session, product_id: int) -> None:
    product = get_product(db, product_id)
    sold = db.scalar(select(func.count(OrderItem.id)).where(OrderItem.product_id == product.id)) or 0
    if sold:
        raise ConflictError("Product appears in orders and cannot be deleted")
    db.delete(product)
    db.commit()


def list_product_sales(db: Session, *, product_id: int, page: PageParams) -> tuple[list[dict], int]:
    """Order lines for one product, newest order first. Raises NotFoundError if the product does not exist."""
    get_product(db, product_id)
    statement = (
        select(OrderItem)
        .join(OrderItem.order)
        .join(Order.user)
        .where(OrderItem.product_id == product_id)
        .order_by(Order.created_at.desc(), OrderItem.id.desc())
    )
    items, total = paginate(db, statement, page)
    return [_sale_row(item) for item in items], total


def _sale_row(item: OrderItem) -> dict:
    return {
        "order_id": item.order_id,
        "order_date": item.order.created_at,
        "order_status": item.order.status,
        "customer_name": item.order.user.name,
        "quantity": item.quantity,
        "unit_price": item.unit_price,
        "subtotal": item.subtotal,
    }
