from typing import Annotated

from fastapi import APIRouter, Query
from fastapi import status as http_status

from app.api.deps import CurrentAdmin, DbSession, SuperAdmin
from app.api.pagination import PageQuery, page_response
from app.api.permissions import WriteAdmin
from app.models import Product
from app.schemas.common import Page
from app.schemas.product import ProductCreate, ProductRead, ProductSaleRead, ProductUpdate
from app.services import product_service

router = APIRouter(prefix="/products", tags=["products"])


@router.get("", response_model=Page[ProductRead])
def list_products(
    _: CurrentAdmin,
    db: DbSession,
    page: PageQuery,
    search: Annotated[str | None, Query(max_length=200)] = None,
    category: Annotated[str | None, Query(max_length=100)] = None,
    low_stock: bool = False,
) -> dict:
    """Products list. low_stock=true returns products with stock at or below the low-stock threshold."""
    items, total = product_service.list_products(
        db,
        search=search,
        category=category,
        low_stock=low_stock,
        page=page,
    )
    return page_response(items, total, page, ProductRead)


@router.get("/categories", response_model=list[str])
def list_categories(_: CurrentAdmin, db: DbSession) -> list[str]:
    """Every distinct product category. Declared before /{product_id} so it is not read as an id."""
    return product_service.list_categories(db)


@router.get("/{product_id}", response_model=ProductRead)
def get_product(product_id: int, _: CurrentAdmin, db: DbSession) -> Product:
    return product_service.get_product(db, product_id)


@router.get("/{product_id}/sales", response_model=Page[ProductSaleRead])
def list_product_sales(product_id: int, _: CurrentAdmin, db: DbSession, page: PageQuery) -> dict:
    """Order lines for one product, newest order first. Read-only; every active admin may read it."""
    rows, total = product_service.list_product_sales(db, product_id=product_id, page=page)
    return page_response(rows, total, page, ProductSaleRead)


@router.post("", response_model=ProductRead, status_code=http_status.HTTP_201_CREATED)
def create_product(body: ProductCreate, _: WriteAdmin, db: DbSession) -> Product:
    return product_service.create_product(db, body)


@router.patch("/{product_id}", response_model=ProductRead)
def update_product(product_id: int, body: ProductUpdate, _: WriteAdmin, db: DbSession) -> Product:
    return product_service.update_product(db, product_id, body)


@router.delete("/{product_id}", status_code=http_status.HTTP_204_NO_CONTENT)
def delete_product(product_id: int, _: SuperAdmin, db: DbSession) -> None:
    product_service.delete_product(db, product_id)
