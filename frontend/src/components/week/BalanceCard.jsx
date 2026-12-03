import { useState } from "react";
import { formatMoney } from "../../lib/format.js";
import { relativeDay } from "../../lib/week.js";
import Modal from "../Modal.jsx";
import BalanceForm from "./BalanceForm.jsx";

/**
 * The bank balance as it stands now: what was entered, minus bills marked cleared since. Also warns
 * when it is out of date and offers a way to update it.
 */
export default function BalanceCard({ balance, current, clearedTotal = "0.00", clearedCount = 0, stale, today, earners }) {
  const [editing, setEditing] = useState(false);
  const amount = current ?? balance?.amount;
  const entered = balance && relativeDay(balance.as_of_date, today).replace(/^on /, "");

  return (
    <section className="week-card balance-card" aria-labelledby="balance-title">
      <h2 id="balance-title">Bank balance</h2>
      {balance ? (
        <>
          <p className={Number(amount) < 0 ? "balance-amount is-negative" : "balance-amount"}>{formatMoney(amount)}</p>
          {clearedCount > 0 ? (
            <p className="muted small">
              {formatMoney(balance.amount)} entered {entered}, minus {formatMoney(clearedTotal)} for {clearedCount}{" "}
              {clearedCount === 1 ? "bill" : "bills"} marked Paid – cleared since.
            </p>
          ) : (
            <p className="muted">As of {entered}</p>
          )}
          {stale && (
            <p className="form-warning">
              This balance is from before this budget week started, so this week's numbers may be off. Update it
              when you can.
            </p>
          )}
        </>
      ) : (
        <p className="muted">Enter what's in your account now. Everything on this page is calculated from it.</p>
      )}
      <button
        type="button"
        className={balance && !stale ? "button" : "button button-primary"}
        onClick={() => setEditing(true)}
      >
        {balance ? "Update balance" : "Enter balance"}
      </button>

      {editing && (
        <Modal title="Update bank balance" onClose={() => setEditing(false)}>
          <BalanceForm
            earners={earners}
            today={today}
            onDone={() => setEditing(false)}
            onCancel={() => setEditing(false)}
          />
        </Modal>
      )}
    </section>
  );
}
