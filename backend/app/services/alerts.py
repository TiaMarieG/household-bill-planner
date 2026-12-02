from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.domain.budget import BillStatus
from app.schemas import AlertsRead
from app.services.bills import list_occurrences, list_pending_withdrawals
from app.services.summary import OVERDUE_LOOKBACK_DAYS

DUE_SOON_DAYS = 3


def build_alerts(session: Session, today: date) -> AlertsRead:
    """Unpaid bills that are overdue or due within DUE_SOON_DAYS, and payments still waiting to clear.

    Autopay due dates start as paid-not-withdrawn, so they never count as overdue or due soon; once their
    date has passed they wait with the other pending payments until someone marks them cleared.
    """
    since = today - timedelta(days=OVERDUE_LOOKBACK_DAYS)
    window = list_occurrences(session, since, today + timedelta(days=DUE_SOON_DAYS))
    unpaid = [item for item in window if item.status is BillStatus.UNPAID]

    return AlertsRead(
        today=today,
        due_soon_days=DUE_SOON_DAYS,
        overdue=[item for item in unpaid if item.due_date < today],
        due_soon=[item for item in unpaid if item.due_date >= today],
        pending=list_pending_withdrawals(session, since, today),
    )
