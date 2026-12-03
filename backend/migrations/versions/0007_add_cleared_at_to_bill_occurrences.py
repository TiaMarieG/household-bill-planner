"""add cleared_at to bill occurrences

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-03
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0007'
down_revision: str | None = '0006'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Record when each due date was marked cleared; existing cleared dates are treated as already in the balance."""
    op.add_column('bill_occurrences', sa.Column('cleared_at', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    """Remove the cleared time."""
    op.drop_column('bill_occurrences', 'cleared_at')
