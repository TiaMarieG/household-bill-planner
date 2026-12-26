"""a link to the site where a bill is paid

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-26
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0014'
down_revision: str | None = '0013'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add bills.payment_url."""
    op.add_column('bills', sa.Column('payment_url', sa.String(length=500), nullable=True))


def downgrade() -> None:
    """Drop bills.payment_url."""
    op.drop_column('bills', 'payment_url')
