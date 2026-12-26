import { useSetBillStatus } from "../../api/hooks.js";
import { STATE_LABELS, needsPaying, occurrenceKey, occurrenceState } from "../../lib/calendar.js";
import { formatDate, formatMoney } from "../../lib/format.js";
import AutopayMark from "../AutopayMark.jsx";
import PayLink from "../PayLink.jsx";
import StatusControl from "./StatusControl.jsx";
import StatusIcon from "./StatusIcon.jsx";
import "./BillStatusList.css";

/** "One-off amount", "Moved from Dec 12" or both, for a due date that differs from its bill; "" otherwise. */
function describeAdjustment(bill) {
  const notes = [];
  if (bill.amount_overridden) notes.push("One-off amount");
  if (bill.due_date !== bill.scheduled_date) notes.push(`Moved from ${formatDate(bill.scheduled_date)}`);
  return notes.join(" · ");
}

/** Bills with their amount, state badge, payment link, Edit button and a status control each; optionally shows each bill's due date. */
export default function BillStatusList({ bills, today, onEdit, showDueDate = false }) {
  const setStatus = useSetBillStatus();

  return (
    <>
      {setStatus.isError && (
        <p className="form-error" role="alert">
          Couldn't save: {setStatus.error.message}
        </p>
      )}
      <ul className="bill-status-list">
        {bills.map((bill) => {
          const state = occurrenceState(bill, today);
          const saving =
            setStatus.isPending && occurrenceKey(setStatus.variables.occurrence) === occurrenceKey(bill);
          const adjustment = describeAdjustment(bill);
          return (
            <li key={occurrenceKey(bill)} className={`panel-bill bill-${state}`}>
              <div className="panel-bill-row">
                <span className="panel-bill-name">
                  {bill.name}
                  {bill.autopay && <AutopayMark />}
                  {!bill.repeats && <span className="tag">One-time</span>}
                </span>
                <span className="panel-bill-amount">{formatMoney(bill.amount)}</span>
              </div>
              <div className="panel-bill-row">
                <span className={`state-badge state-${state}`}>
                  <StatusIcon state={state} /> {STATE_LABELS[state]}
                </span>
                {showDueDate && <span className="panel-bill-due">{formatDate(bill.due_date)}</span>}
                <span className="row-actions">
                  {bill.payment_url && <PayLink url={bill.payment_url} name={bill.name} toPay={needsPaying(bill)} />}
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => onEdit(bill)}
                    aria-label={`Edit ${bill.name}`}
                  >
                    Edit
                  </button>
                </span>
              </div>
              {adjustment && <p className="muted small panel-bill-note">{adjustment}</p>}
              <StatusControl
                occurrence={bill}
                disabled={saving}
                onChange={(status) => setStatus.mutate({ occurrence: bill, status })}
              />
            </li>
          );
        })}
      </ul>
    </>
  );
}
