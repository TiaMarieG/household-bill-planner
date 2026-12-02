import { useEffect, useRef } from "react";
import { formatLongDate, formatMoney } from "../../lib/format.js";
import { sumMoney } from "../../lib/money.js";
import BillStatusList from "./BillStatusList.jsx";

/** Side panel listing every bill due on one day, with its total and a status control for each bill. */
export default function DayPanel({ iso, bills, paidPeople, today, onClose }) {
  const headingRef = useRef(null);
  const headingId = `day-panel-${iso}`;

  useEffect(() => {
    headingRef.current?.focus();
  }, [iso]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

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
          <BillStatusList bills={bills} today={today} />
        </>
      )}
    </aside>
  );
}
