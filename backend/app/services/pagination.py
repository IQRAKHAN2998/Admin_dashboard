from dataclasses import dataclass
from typing import Any

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session


@dataclass(frozen=True)
class PageParams:
    page: int = 1
    page_size: int = 20

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


def paginate(db: Session, statement: Select[Any], params: PageParams) -> tuple[list[Any], int]:
    """Return one page of rows and the total number of matching rows."""
    total = db.scalar(select(func.count()).select_from(statement.order_by(None).subquery())) or 0
    rows = db.scalars(statement.limit(params.page_size).offset(params.offset)).all()
    return list(rows), int(total)
