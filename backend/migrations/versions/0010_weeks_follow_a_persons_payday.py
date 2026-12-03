"""budget weeks can follow a person's payday

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-03
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0010'
down_revision: str | None = '0009'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Link the budget weeks to a person, starting with an active person whose paydays they already match."""
    op.add_column('household_settings', sa.Column('follows_earner_id', sa.Integer(), nullable=True))
    op.create_foreign_key(
        op.f('fk_household_settings_follows_earner_id_earners'),
        'household_settings',
        'earners',
        ['follows_earner_id'],
        ['id'],
        ondelete='SET NULL',
    )
    op.execute(
        """
        UPDATE household_settings AS settings
        SET follows_earner_id = (
            SELECT earners.id
            FROM earners
            WHERE earners.is_active
              AND earners.weeks_per_period = settings.budget_weeks_per_period
              AND (settings.budget_anchor_payday - earners.anchor_payday) % (7 * earners.weeks_per_period) = 0
            ORDER BY earners.id
            LIMIT 1
        )
        """
    )


def downgrade() -> None:
    """Drop the link; the weeks keep the payday they had."""
    op.drop_constraint(op.f('fk_household_settings_follows_earner_id_earners'), 'household_settings', type_='foreignkey')
    op.drop_column('household_settings', 'follows_earner_id')
