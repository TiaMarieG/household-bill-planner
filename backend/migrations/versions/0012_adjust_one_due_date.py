"""let one due date move to another day, and leave its status automatic until someone sets it

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-26
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0012'
down_revision: str | None = '0011'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add bill_occurrences.moved_to and allow a null status."""
    op.add_column('bill_occurrences', sa.Column('moved_to', sa.Date(), nullable=True))
    op.alter_column('bill_occurrences', 'status', nullable=True, server_default=None)


def downgrade() -> None:
    """Drop moved_to and fill automatic statuses with unpaid."""
    op.execute("UPDATE bill_occurrences SET status = 'unpaid' WHERE status IS NULL")
    op.alter_column('bill_occurrences', 'status', nullable=False, server_default='unpaid')
    op.drop_column('bill_occurrences', 'moved_to')
