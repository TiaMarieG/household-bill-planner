"""add debts

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-03
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0008'
down_revision: str | None = '0007'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add debts, their statement balances, and payments made outside a linked bill."""
    op.create_table('debts',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=100), nullable=False),
    sa.Column('kind', sa.Enum('credit_card', 'loan', name='debtkind', native_enum=False, create_constraint=True, length=20), nullable=False),
    sa.Column('apr', sa.Numeric(precision=5, scale=2), nullable=False),
    sa.Column('annual_fee', sa.Numeric(precision=12, scale=2), nullable=True),
    sa.Column('annual_fee_month', sa.Integer(), nullable=True),
    sa.Column('credit_limit', sa.Numeric(precision=12, scale=2), nullable=True),
    sa.Column('original_balance', sa.Numeric(precision=12, scale=2), nullable=True),
    sa.Column('bill_id', sa.Integer(), nullable=True),
    sa.Column('payments_start', sa.Date(), nullable=True),
    sa.Column('paid_off_on', sa.Date(), nullable=True),
    sa.Column('closed_on', sa.Date(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("kind = 'credit_card' OR (annual_fee IS NULL AND credit_limit IS NULL)", name=op.f('ck_debts_loan_has_no_card_fields')),
    sa.CheckConstraint('(annual_fee IS NULL) = (annual_fee_month IS NULL)', name=op.f('ck_debts_annual_fee_has_month')),
    sa.CheckConstraint('annual_fee IS NULL OR annual_fee > 0', name=op.f('ck_debts_annual_fee_positive')),
    sa.CheckConstraint('annual_fee_month IS NULL OR annual_fee_month BETWEEN 1 AND 12', name=op.f('ck_debts_annual_fee_month_valid')),
    sa.CheckConstraint('apr >= 0 AND apr <= 100', name=op.f('ck_debts_apr_in_range')),
    sa.CheckConstraint('credit_limit IS NULL OR credit_limit > 0', name=op.f('ck_debts_credit_limit_positive')),
    sa.CheckConstraint('original_balance IS NULL OR original_balance > 0', name=op.f('ck_debts_original_balance_positive')),
    sa.ForeignKeyConstraint(['bill_id'], ['bills.id'], name=op.f('fk_debts_bill_id_bills'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_debts')),
    sa.UniqueConstraint('bill_id', name=op.f('uq_debts_bill_id'))
    )
    op.create_table('debt_balances',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('debt_id', sa.Integer(), nullable=False),
    sa.Column('amount', sa.Numeric(precision=12, scale=2), nullable=False),
    sa.Column('as_of_date', sa.Date(), nullable=False),
    sa.Column('recorded_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('amount >= 0', name=op.f('ck_debt_balances_amount_not_negative')),
    sa.ForeignKeyConstraint(['debt_id'], ['debts.id'], name=op.f('fk_debt_balances_debt_id_debts'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_debt_balances'))
    )
    op.create_index(op.f('ix_debt_balances_debt_id'), 'debt_balances', ['debt_id'], unique=False)
    op.create_table('debt_payments',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('debt_id', sa.Integer(), nullable=False),
    sa.Column('amount', sa.Numeric(precision=12, scale=2), nullable=False),
    sa.Column('paid_on', sa.Date(), nullable=False),
    sa.Column('recorded_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('amount > 0', name=op.f('ck_debt_payments_amount_positive')),
    sa.ForeignKeyConstraint(['debt_id'], ['debts.id'], name=op.f('fk_debt_payments_debt_id_debts'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_debt_payments'))
    )
    op.create_index(op.f('ix_debt_payments_debt_id'), 'debt_payments', ['debt_id'], unique=False)


def downgrade() -> None:
    """Remove debts and everything recorded about them."""
    op.drop_index(op.f('ix_debt_payments_debt_id'), table_name='debt_payments')
    op.drop_table('debt_payments')
    op.drop_index(op.f('ix_debt_balances_debt_id'), table_name='debt_balances')
    op.drop_table('debt_balances')
    op.drop_table('debts')
