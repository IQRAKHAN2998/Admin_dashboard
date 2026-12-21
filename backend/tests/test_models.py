from sqlalchemy import Float, Numeric, UniqueConstraint
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import configure_mappers
from sqlalchemy.schema import CreateTable

from app.db.base import Base
import app.models  # noqa: F401  (registers all models)

EXPECTED_TABLES = {
    "admins",
    "users",
    "products",
    "orders",
    "order_items",
    "transactions",
    "notifications",
    "app_settings",
}
# order_items and app_settings are intentionally not timestamped (the spec lists no created_at for them)
TIMESTAMPED_TABLES = EXPECTED_TABLES - {"order_items", "app_settings"}


def test_all_models_registered_on_metadata() -> None:
    assert set(Base.metadata.tables) == EXPECTED_TABLES


def test_relationships_configure() -> None:
    # Raises if any relationship or back_populates pair is invalid
    configure_mappers()


def test_every_table_has_id_primary_key() -> None:
    for table in Base.metadata.sorted_tables:
        assert [c.name for c in table.primary_key.columns] == ["id"], table.name


def test_timestamped_tables_have_created_at() -> None:
    for name in TIMESTAMPED_TABLES:
        assert "created_at" in Base.metadata.tables[name].c, name


def test_app_settings_has_id_primary_key_and_unique_key() -> None:
    table = Base.metadata.tables["app_settings"]
    assert [c.name for c in table.primary_key.columns] == ["id"]
    unique_column_sets = [
        {c.name for c in constraint.columns} for constraint in table.constraints if isinstance(constraint, UniqueConstraint)
    ]
    assert {"key"} in unique_column_sets


def test_monetary_columns_are_numeric_not_float() -> None:
    money_columns = {
        "products": ["price"],
        "orders": ["total_amount"],
        "order_items": ["unit_price", "subtotal"],
        "transactions": ["amount"],
    }
    for table_name, columns in money_columns.items():
        for column_name in columns:
            column_type = Base.metadata.tables[table_name].c[column_name].type
            assert isinstance(column_type, Numeric), f"{table_name}.{column_name}"
            assert not isinstance(column_type, Float), f"{table_name}.{column_name}"


def test_foreign_keys_point_to_expected_tables() -> None:
    tables = Base.metadata.tables
    expected = {
        ("orders", "user_id"): "users.id",
        ("transactions", "order_id"): "orders.id",
        ("notifications", "admin_id"): "admins.id",
        ("order_items", "order_id"): "orders.id",
        ("order_items", "product_id"): "products.id",
    }
    for (table_name, column_name), target in expected.items():
        fks = tables[table_name].c[column_name].foreign_keys
        assert {fk.target_fullname for fk in fks} == {target}, f"{table_name}.{column_name}"


def test_notification_belongs_to_an_admin() -> None:
    assert Base.metadata.tables["notifications"].c.admin_id.nullable is False


def test_ddl_compiles_with_expected_constraints() -> None:
    dialect = postgresql.dialect()
    ddl = {
        table.name: str(CreateTable(table).compile(dialect=dialect))
        for table in Base.metadata.sorted_tables
    }
    for name, text in ddl.items():
        assert "PRIMARY KEY" in text, name

    assert "REFERENCES users (id) ON DELETE RESTRICT" in ddl["orders"]
    assert "REFERENCES admins (id) ON DELETE CASCADE" in ddl["notifications"]
    assert "REFERENCES orders (id) ON DELETE CASCADE" in ddl["order_items"]
    assert "REFERENCES products (id) ON DELETE RESTRICT" in ddl["order_items"]
    assert "CHECK (subtotal = quantity * unit_price)" in ddl["order_items"]
    assert "UNIQUE (order_id, product_id)" in ddl["order_items"]
