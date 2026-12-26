import { useId, useState } from "react";
import { useOccurrences, useOverdue } from "../../api/hooks.js";
import { addDays, needsPaying } from "../../lib/calendar.js";
import { formatMoney } from "../../lib/format.js";
import { sumMoney } from "../../lib/money.js";
import EditBillDialog from "../bills/EditBillDialog.jsx";
import BillStatusList from "./BillStatusList.jsx";

const DAYS_AHEAD = 14;

/**
 * Bills still to be paid by hand, oldest first: everything overdue and the next two weeks. Marking one
 * Processing or Paid takes it off the list. Autopay bills are left out, since the bank pays them.
 */
export default function CalendarToPay({ today }) {
  const titleId = useId();
  const [editing, setEditing] = useState(null);
  const overdue = useOverdue();
  const upcoming = useOccurrences(today, addDays(today, DAYS_AHEAD));
  const failed = [overdue, upcoming].find((query) => query.isError);
  const ready = overdue.isSuccess && upcoming.isSuccess;
  const bills = ready ? [...overdue.data, ...upcoming.data].filter(needsPaying) : [];

  return (
    <section className="week-card" aria-labelledby={titleId}>
      <h2 id={titleId}>To pay</h2>
      <p className="muted small">Unpaid bills you pay yourself: overdue ones and the next {DAYS_AHEAD} days.</p>
      {failed && (
        <div className="form-error" role="alert">
          <p>Couldn't load bills to pay: {failed.error.message}</p>
          <button type="button" className="button" onClick={() => failed.refetch()}>
            Try again
          </button>
        </div>
      )}
      {!failed && !ready && <p className="muted">Loading…</p>}
      {ready && bills.length === 0 && <p>Nothing to pay right now.</p>}
      {bills.length > 0 && (
        <p className="day-panel-total">
          {bills.length} {bills.length === 1 ? "bill" : "bills"} ·{" "}
          <strong>{formatMoney(sumMoney(bills.map((bill) => bill.amount)))}</strong>
        </p>
      )}
      <BillStatusList bills={bills} today={today} onEdit={setEditing} showDueDate />
      {editing && <EditBillDialog occurrence={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
