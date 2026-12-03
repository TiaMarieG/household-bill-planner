"""remember when a bank balance was confirmed to include bills paid since

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-03
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0011'
down_revision: str | None = '0010'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add balance_snapshots.checked_at."""
    op.add_column('balance_snapshots', sa.Column('checked_at', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    """Drop balance_snapshots.checked_at."""
    op.drop_column('balance_snapshots', 'checked_at')
