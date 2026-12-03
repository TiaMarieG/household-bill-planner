"""add savings goals

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-03
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0009'
down_revision: str | None = '0008'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add savings goals and the balances read off each savings account."""
    op.create_table('savings_goals',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=100), nullable=False),
    sa.Column('bill_id', sa.Integer(), nullable=True),
    sa.Column('target_amount', sa.Numeric(precision=12, scale=2), nullable=True),
    sa.Column('target_date', sa.Date(), nullable=True),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('target_amount IS NULL OR target_amount > 0', name=op.f('ck_savings_goals_target_amount_positive')),
    sa.ForeignKeyConstraint(['bill_id'], ['bills.id'], name=op.f('fk_savings_goals_bill_id_bills'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_savings_goals')),
    sa.UniqueConstraint('bill_id', name=op.f('uq_savings_goals_bill_id'))
    )
    op.create_table('savings_balances',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('goal_id', sa.Integer(), nullable=False),
    sa.Column('amount', sa.Numeric(precision=12, scale=2), nullable=False),
    sa.Column('as_of_date', sa.Date(), nullable=False),
    sa.Column('recorded_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('amount >= 0', name=op.f('ck_savings_balances_amount_not_negative')),
    sa.ForeignKeyConstraint(['goal_id'], ['savings_goals.id'], name=op.f('fk_savings_balances_goal_id_savings_goals'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_savings_balances'))
    )
    op.create_index(op.f('ix_savings_balances_goal_id'), 'savings_balances', ['goal_id'], unique=False)


def downgrade() -> None:
    """Remove savings goals and their balances; their transfer bills stay as ordinary bills."""
    op.drop_index(op.f('ix_savings_balances_goal_id'), table_name='savings_balances')
    op.drop_table('savings_balances')
    op.drop_table('savings_goals')
