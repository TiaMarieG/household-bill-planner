import { useSetBillStatus } from "../../api/hooks.js";
import { STATE_LABELS, occurrenceState } from "../../lib/calendar.js";
import { formatDate, formatMoney } from "../../lib/format.js";
import AutopayMark from "../AutopayMark.jsx";
import StatusControl from "./StatusControl.jsx";
import StatusIcon from "./StatusIcon.jsx";
import "./BillStatusList.css";

/** Bills with their amount, state badge, Edit button and a status control each; optionally shows each bill's due date. */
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
            setStatus.isPending &&
            setStatus.variables?.occurrence.bill_id === bill.bill_id &&
            setStatus.variables?.occurrence.due_date === bill.due_date;
          return (
            <li key={`${bill.bill_id}-${bill.due_date}`} className={`panel-bill bill-${state}`}>
              <div className="panel-bill-row">
                <span className="panel-bill-name">
                  {bill.name}
                  {bill.autopay && <AutopayMark />}
                </span>
                <span className="panel-bill-amount">{formatMoney(bill.amount)}</span>
              </div>
              <div className="panel-bill-row">
                <span className={`state-badge state-${state}`}>
                  <StatusIcon state={state} /> {STATE_LABELS[state]}
                </span>
                {showDueDate && <span className="panel-bill-due">Due {formatDate(bill.due_date)}</span>}
                {bill.amount_overridden && <span className="muted small">One-off amount</span>}
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => onEdit(bill)}
                  aria-label={`Edit ${bill.name}`}
                >
                  Edit
                </button>
              </div>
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
