import logging

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.db.session import get_engine

logger = logging.getLogger(__name__)


def check_database_connection() -> bool:
    """Return True if the database accepts a connection and runs a trivial query.

    Errors are logged by exception type only, so credentials never reach the logs.
    """
    try:
        with get_engine().connect() as connection:
            connection.execute(text("SELECT 1"))
        return True
    except SQLAlchemyError as exc:
        logger.warning("Database connection check failed (%s)", type(exc).__name__)
        return False
