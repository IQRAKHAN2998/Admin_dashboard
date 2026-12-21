"""app settings: integer id primary key and unique key

app_settings was created with key as its primary key. Every table in this project has an integer id
primary key (tests/test_models.py enforces this), so this revision rebuilds the table with id as the
primary key and key as a unique column. Existing rows are copied across unchanged.

Revision ID: d8b3f1a6c502
Revises: c2d9f4a8e317
Create Date: 2026-12-19 13:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "d8b3f1a6c502"
down_revision: Union[str, None] = "c2d9f4a8e317"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Move the old table aside and rename its primary key, so the standard name pk_app_settings is free.
    op.rename_table("app_settings", "app_settings_old")
    op.execute("ALTER TABLE app_settings_old RENAME CONSTRAINT pk_app_settings TO pk_app_settings_old")

    op.create_table(
        "app_settings",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("key", sa.String(length=64), nullable=False),
        sa.Column("value", sa.String(length=255), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_app_settings"),
        sa.UniqueConstraint("key", name="uq_app_settings_key"),
    )
    op.execute("INSERT INTO app_settings (key, value) SELECT key, value FROM app_settings_old")
    op.drop_table("app_settings_old")


def downgrade() -> None:
    # Move the new table aside, rename its constraints, and rebuild the original shape with key as primary key.
    op.rename_table("app_settings", "app_settings_new")
    op.execute("ALTER TABLE app_settings_new RENAME CONSTRAINT pk_app_settings TO pk_app_settings_new")
    op.execute("ALTER TABLE app_settings_new RENAME CONSTRAINT uq_app_settings_key TO uq_app_settings_key_new")

    op.create_table(
        "app_settings",
        sa.Column("key", sa.String(length=64), nullable=False),
        sa.Column("value", sa.String(length=255), nullable=False),
        sa.PrimaryKeyConstraint("key", name="pk_app_settings"),
    )
    op.execute("INSERT INTO app_settings (key, value) SELECT key, value FROM app_settings_new")
    op.drop_table("app_settings_new")
