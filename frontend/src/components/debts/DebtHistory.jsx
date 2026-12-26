import { useRef, useState } from "react";
import { useDebtHistory, useDeleteDebtBalance, useDeleteDebtPayment } from "../../api/hooks.js";
import { formatDate, formatMoney } from "../../lib/format.js";

/** One saved entry with a Delete button that asks once more before deleting. */
function HistoryRow({ what, note, asking, busy, onAsk, onKeep, onDelete }) {
  return (
    <li>
      <span className="debt-history-entry">
        {what}
        {note && <span className="tag">{note}</span>}
      </span>
      {onAsk && (
        <span className="row-actions">
          {asking ? (
            <>
              <button type="button" className="button button-small" onClick={onKeep} disabled={busy}>
                Keep
              </button>
              <button
                type="button"
                className="button button-small button-danger"
                onClick={onDelete}
                disabled={busy}
                aria-label={`Yes, delete ${what}`}
                autoFocus
              >
                {busy ? "Deleting…" : "Yes, delete"}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="button button-small button-danger-text"
              onClick={onAsk}
              disabled={busy}
              aria-label={`Delete ${what}`}
            >
              Delete
            </button>
          )}
        </span>
      )}
    </li>
  );
}

/**
 * Payments logged by hand and statement balances for one debt, newest first, so a mistake can be deleted.
 * Tags say which statement the balance starts from and which payments that statement already includes.
 */
export default function DebtHistory({ debt }) {
  const history = useDebtHistory(debt.id);
  const deletePayment = useDeleteDebtPayment();
  const deleteBalance = useDeleteDebtBalance();
  const [asking, setAsking] = useState(null);
  const [done, setDone] = useState("");
  const doneRef = useRef(null);

  if (history.isPending) return <p className="muted">Loading history…</p>;
  if (history.isError) {
    return (
      <p className="form-error" role="alert">
        Couldn't load history: {history.error.message}
      </p>
    );
  }

  const { payments, balances } = history.data;
  const [current] = balances;
  const error = deletePayment.error ?? deleteBalance.error;

  const row = (key, what, note, mutation, entryId) => ({
    what,
    note,
    asking: asking === key,
    busy: mutation.isPending,
    onAsk: () => {
      deletePayment.reset();
      deleteBalance.reset();
      setDone("");
      setAsking(key);
    },
    onKeep: () => setAsking(null),
    onDelete: () =>
      mutation.mutate(
        { id: debt.id, entryId },
        {
          onSuccess: () => {
            setAsking(null);
            setDone(`Deleted ${what}.`);
            doneRef.current?.focus();
          },
        }
      ),
  });

  return (
    <div className="debt-history">
      <p className="muted small" role="status" tabIndex={-1} ref={doneRef}>
        {done || "Deleting an entry updates the balance right away. To correct one, delete it and enter it again."}
      </p>
      {error && (
        <p className="form-error" role="alert">
          Couldn't delete it: {error.message}
        </p>
      )}

      <h3>Payments you logged</h3>
      {payments.length === 0 ? (
        <p className="muted">None yet.</p>
      ) : (
        <ul>
          {payments.map((payment) => (
            <HistoryRow
              key={payment.id}
              {...row(
                `payment-${payment.id}`,
                `${formatMoney(payment.amount)} paid ${formatDate(payment.paid_on)}`,
                Date.parse(payment.recorded_at) > Date.parse(current.recorded_at) ? null : "In the statement",
                deletePayment,
                payment.id
              )}
            />
          ))}
        </ul>
      )}
      {debt.bill_name && (
        <p className="muted small">Payments made through the “{debt.bill_name}” bill are changed on the calendar.</p>
      )}

      <h3>Statement balances</h3>
      <ul>
        {balances.map((balance) => {
          const entry = row(
            `balance-${balance.id}`,
            `${formatMoney(balance.amount)} on ${formatDate(balance.as_of_date)}`,
            balance === current ? "Current" : null,
            deleteBalance,
            balance.id
          );
          return <HistoryRow key={balance.id} {...entry} onAsk={balances.length > 1 ? entry.onAsk : undefined} />;
        })}
      </ul>
      {balances.length === 1 && (
        <p className="muted small">
          A debt needs one statement balance. If this one is wrong, use Update balance to add the right one first.
        </p>
      )}
    </div>
  );
}
