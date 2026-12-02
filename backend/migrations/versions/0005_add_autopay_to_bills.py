"""add autopay to bills

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-02
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0005'
down_revision: str | None = '0004'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add the autopay flag to bills; existing bills are not autopay."""
    op.add_column('bills', sa.Column('autopay', sa.Boolean(), server_default=sa.text('false'), nullable=False))


def downgrade() -> None:
    """Remove the autopay flag."""
    op.drop_column('bills', 'autopay')
