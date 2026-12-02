"""add expected paycheck amounts

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-02
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0006'
down_revision: str | None = '0005'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add expected take-home amounts for individual paychecks."""
    op.create_table('paycheck_amounts',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('earner_id', sa.Integer(), nullable=False),
    sa.Column('payday', sa.Date(), nullable=False),
    sa.Column('net', sa.Numeric(precision=12, scale=2), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('net >= 0', name=op.f('ck_paycheck_amounts_net_not_negative')),
    sa.ForeignKeyConstraint(['earner_id'], ['earners.id'], name=op.f('fk_paycheck_amounts_earner_id_earners'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_paycheck_amounts')),
    sa.UniqueConstraint('earner_id', 'payday', name='uq_paycheck_amounts_earner_id_payday')
    )


def downgrade() -> None:
    """Remove expected paycheck amounts."""
    op.drop_table('paycheck_amounts')
