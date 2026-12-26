import { useId, useState } from "react";
import { useBills, useCreateBill, useDeleteBill, useUpdateBill } from "../../api/hooks.js";
import { describeSchedule } from "../../lib/bills.js";
import { formatDate, formatMoney } from "../../lib/format.js";
import AutopayMark from "../AutopayMark.jsx";
import ConfirmDialog from "../ConfirmDialog.jsx";
import Modal from "../Modal.jsx";
import PayLink from "../PayLink.jsx";
import BillForm from "./BillForm.jsx";
import "./BillsPanel.css";

/** "Next ..." text for a bill: its next due date, "Ended", or nothing for archived bills. */
function nextDueText(bill) {
  if (!bill.is_active) return null;
  return bill.next_due_date ? `Next ${formatDate(bill.next_due_date)}` : "Ended";
}

/** Every bill beside the calendar, with add, edit, archive/restore and delete (with confirmation). */
export default function BillsPanel() {
  const titleId = useId();
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const bills = useBills(showArchived);
  const createBill = useCreateBill();
  const updateBill = useUpdateBill();
  const deleteBill = useDeleteBill();

  const formOpen = editing !== null;
  const editingBill = editing === "new" ? null : editing;
  const saving = createBill.isPending || updateBill.isPending;
  const saveError = (editingBill ? updateBill.error : createBill.error)?.message;

  const openForm = (bill) => {
    createBill.reset();
    updateBill.reset();
    setEditing(bill ?? "new");
  };

  const save = (payload) => {
    const options = { onSuccess: () => setEditing(null) };
    if (editingBill) updateBill.mutate({ id: editingBill.id, changes: payload }, options);
    else createBill.mutate(payload, options);
  };

  const setActive = (bill, isActive, onSuccess) =>
    updateBill.mutate({ id: bill.id, changes: { is_active: isActive } }, { onSuccess });

  const openDelete = (bill) => {
    deleteBill.reset();
    updateBill.reset();
    setDeleting(bill);
  };

  return (
    <section className="week-card bills-panel" aria-labelledby={titleId}>
      <header className="bills-panel-header">
        <h2 id={titleId}>Bills</h2>
        <button type="button" className="button button-small button-primary" onClick={() => openForm(null)}>
          Add bill
        </button>
      </header>

      <label className="checkbox">
        <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
        Show archived bills
      </label>

      {bills.isPending && <p className="muted">Loading bills…</p>}
      {bills.isError && (
        <div className="form-error" role="alert">
          <p>Couldn't load bills: {bills.error.message}</p>
          <button type="button" className="button" onClick={() => bills.refetch()}>
            Try again
          </button>
        </div>
      )}
      {bills.isSuccess && bills.data.length === 0 && (
        <p className="muted">No bills yet. Add your first one to see it on the calendar.</p>
      )}
      {!deleting && updateBill.isError && !formOpen && (
        <p className="form-error" role="alert">
          Couldn't update the bill: {updateBill.error.message}
        </p>
      )}

      {bills.isSuccess && bills.data.length > 0 && (
        <ul className="bill-rows">
          {bills.data.map((bill) => {
            const next = nextDueText(bill);
            return (
              <li
                key={bill.id}
                className={bill.is_active ? "bill-row" : "bill-row is-archived"}
                aria-labelledby={`bill-${bill.id}-name`}
              >
                <div className="bill-row-top">
                  <span className="bill-row-name">
                    <span id={`bill-${bill.id}-name`}>{bill.name}</span>
                    {bill.autopay && <AutopayMark />}
                    {bill.frequency === "once" && <span className="tag">One-time</span>}
                    {bill.savings_goal_id && <span className="tag">Savings</span>}
                    {!bill.is_active && <span className="tag">Archived</span>}
                  </span>
                  <span className="bill-row-amount">{formatMoney(bill.amount)}</span>
                </div>
                <p className="muted small bill-row-schedule">
                  {describeSchedule(bill)}
                  {next && <> · {next}</>}
                </p>
                <div className="row-actions">
                  {bill.payment_url && <PayLink url={bill.payment_url} name={bill.name} />}
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => openForm(bill)}
                    aria-label={`Edit ${bill.name}`}
                  >
                    Edit
                  </button>
                  {bill.is_active ? (
                    <button
                      type="button"
                      className="button button-small"
                      onClick={() => setActive(bill, false)}
                      aria-label={`Archive ${bill.name}`}
                    >
                      Archive
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="button button-small"
                      onClick={() => setActive(bill, true)}
                      aria-label={`Restore ${bill.name}`}
                    >
                      Restore
                    </button>
                  )}
                  <button
                    type="button"
                    className="button button-small button-danger-text"
                    onClick={() => openDelete(bill)}
                    aria-label={`Delete ${bill.name}`}
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {formOpen && (
        <Modal title={editingBill ? `Edit ${editingBill.name}` : "Add bill"} onClose={() => setEditing(null)}>
          <BillForm
            bill={editingBill}
            saving={saving}
            serverError={saveError}
            onSubmit={save}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          busy={deleteBill.isPending || updateBill.isPending}
          error={(deleteBill.error ?? updateBill.error)?.message}
          onCancel={() => setDeleting(null)}
          actions={[
            ...(deleting.is_active
              ? [{ label: "Archive instead", onClick: () => setActive(deleting, false, () => setDeleting(null)) }]
              : []),
            {
              label: "Delete permanently",
              danger: true,
              onClick: () => deleteBill.mutate(deleting.id, { onSuccess: () => setDeleting(null) }),
            },
          ]}
        >
          <p>
            This permanently removes <strong>{deleting.name}</strong> and its entire payment history. It can't be
            undone.
          </p>
          {deleting.is_active && (
            <p className="muted">To stop seeing it but keep its history, archive it instead.</p>
          )}
        </ConfirmDialog>
      )}
    </section>
  );
}
