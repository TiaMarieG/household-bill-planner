from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.domain.budget import BillStatus, budget_window_containing
from app.schemas import AlertsRead
from app.services.bills import list_occurrences, list_pending_withdrawals
from app.services.household import SettingsNotConfigured, get_settings
from app.services.summary import OVERDUE_LOOKBACK_DAYS

FALLBACK_DAYS = 3


def current_period_end(session: Session, today: date) -> tuple[date, bool]:
    """Last day of the pay period containing today, or FALLBACK_DAYS ahead when no payday is set up."""
    try:
        schedule = get_settings(session).schedule()
    except SettingsNotConfigured:
        return today + timedelta(days=FALLBACK_DAYS), False
    return budget_window_containing(schedule, today).end, True


def build_alerts(session: Session, today: date) -> AlertsRead:
    """Unpaid bills that are overdue or still due this pay period, and payments still processing.

    Autopay dates stay unpaid until their due date, so upcoming ones are listed as left this period;
    on the day they're due they move to processing until someone marks them cleared.
    """
    period_end, is_pay_period = current_period_end(session, today)
    since = today - timedelta(days=OVERDUE_LOOKBACK_DAYS)
    unpaid = [
        item for item in list_occurrences(session, since, period_end, today) if item.status is BillStatus.UNPAID
    ]

    return AlertsRead(
        today=today,
        period_end=period_end,
        is_pay_period=is_pay_period,
        overdue=[item for item in unpaid if item.due_date < today],
        left_this_period=[item for item in unpaid if item.due_date >= today],
        pending=list_pending_withdrawals(session, since, today),
    )
