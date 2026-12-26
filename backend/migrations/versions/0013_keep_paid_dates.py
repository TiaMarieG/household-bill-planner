"""keep paid due dates as they were when a bill changes

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-26
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0013'
down_revision: str | None = '0012'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add bill_occurrences.kept_amount and bills.schedule_from."""
    op.add_column('bill_occurrences', sa.Column('kept_amount', sa.Numeric(precision=12, scale=2), nullable=True))
    op.add_column('bills', sa.Column('schedule_from', sa.Date(), nullable=True))


def downgrade() -> None:
    """Drop both; past dates go back to following the bill."""
    op.drop_column('bills', 'schedule_from')
    op.drop_column('bill_occurrences', 'kept_amount')
