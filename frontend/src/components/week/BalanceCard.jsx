import { useState } from "react";
import { formatMoney } from "../../lib/format.js";
import { relativeDay } from "../../lib/week.js";
import Modal from "../Modal.jsx";
import BalanceForm from "./BalanceForm.jsx";

/** The bank balance the projection starts from, a warning when it is out of date, and a way to update it. */
export default function BalanceCard({ balance, stale, today, earners }) {
  const [editing, setEditing] = useState(false);

  return (
    <section className="week-card balance-card" aria-labelledby="balance-title">
      <h2 id="balance-title">Bank balance</h2>
      {balance ? (
        <>
          <p className={Number(balance.amount) < 0 ? "balance-amount is-negative" : "balance-amount"}>
            {formatMoney(balance.amount)}
          </p>
          <p className="muted">As of {relativeDay(balance.as_of_date, today).replace(/^on /, "")}</p>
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
