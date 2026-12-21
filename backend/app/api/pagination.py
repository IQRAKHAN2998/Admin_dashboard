from typing import Annotated, Any, TypeVar

from fastapi import Depends, Query
from pydantic import BaseModel

from app.services.pagination import PageParams

ModelT = TypeVar("ModelT", bound=BaseModel)


def get_page_params(
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PageParams:
    return PageParams(page=page, page_size=page_size)


PageQuery = Annotated[PageParams, Depends(get_page_params)]


def page_response(
    items: list[Any],
    total: int,
    params: PageParams,
    read_model: type[ModelT],
) -> dict[str, Any]:
    """Shape a page of ORM objects into the Page[...] response body."""
    return {
        "items": [read_model.model_validate(item) for item in items],
        "total": total,
        "page": params.page,
        "page_size": params.page_size,
    }
