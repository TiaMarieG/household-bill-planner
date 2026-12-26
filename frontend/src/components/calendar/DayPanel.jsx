import { useEffect, useRef, useState } from "react";
import { formatLongDate, formatMoney } from "../../lib/format.js";
import { sumMoney } from "../../lib/money.js";
import EditBillDialog from "../bills/EditBillDialog.jsx";
import BillStatusList from "./BillStatusList.jsx";

/**
 * Side panel listing every bill due on one day, with its total, and a status control and Edit button for each bill.
 * Escape closes the panel, unless a pop-up window is open over it; then it closes only that window.
 */
export default function DayPanel({ iso, bills, paidPeople, today, onClose }) {
  const headingRef = useRef(null);
  const [editing, setEditing] = useState(null);
  const headingId = `day-panel-${iso}`;

  useEffect(() => {
    headingRef.current?.focus();
  }, [iso]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape" && editing === null && !document.querySelector("dialog[open]")) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, editing]);

  return (
    <aside className="day-panel" role="dialog" aria-labelledby={headingId}>
      <header className="day-panel-header">
        <h2 id={headingId} ref={headingRef} tabIndex={-1}>
          {formatLongDate(iso)}
        </h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close day details">
          ×
        </button>
      </header>

      {paidPeople.length > 0 && <p className="payday-note">Payday for {paidPeople.join(" and ")}</p>}

      {bills.length === 0 ? (
        <p className="muted">No bills due.</p>
      ) : (
        <>
          <p className="day-panel-total">
            {bills.length} {bills.length === 1 ? "bill" : "bills"} ·{" "}
            <strong>{formatMoney(sumMoney(bills.map((bill) => bill.amount)))}</strong>
          </p>
          <BillStatusList bills={bills} today={today} onEdit={setEditing} />
        </>
      )}

      {editing && (
        <EditBillDialog occurrence={editing} onClose={() => setEditing(null)} />
      )}
    </aside>
  );
}
