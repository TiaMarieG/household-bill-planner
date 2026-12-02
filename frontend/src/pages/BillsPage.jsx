import { useState } from "react";
import { useBills, useCreateBill, useDeleteBill, useUpdateBill } from "../api/hooks.js";
import AutopayMark from "../components/AutopayMark.jsx";
import BillForm from "../components/bills/BillForm.jsx";
import ConfirmDialog from "../components/ConfirmDialog.jsx";
import Modal from "../components/Modal.jsx";
import { describeSchedule } from "../lib/bills.js";
import { formatDate, formatMoney } from "../lib/format.js";
import "./BillsPage.css";

/** "Next due" column text: a date, "Ended", or nothing for archived bills. */
function nextDueText(bill) {
  if (!bill.is_active) return "—";
  return bill.next_due_date ? formatDate(bill.next_due_date) : "Ended";
}

/** List of bills with add, edit, archive/restore and delete (with confirmation). */
export default function BillsPage() {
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
    <section className="bills-page">
      <header className="page-header">
        <h1>Bills</h1>
        <button type="button" className="button button-primary" onClick={() => openForm(null)}>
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
        <div className="empty-state">
          <p>No bills yet. Add your first one to see it on the calendar.</p>
        </div>
      )}
      {!deleting && updateBill.isError && !formOpen && (
        <p className="form-error" role="alert">
          Couldn't update the bill: {updateBill.error.message}
        </p>
      )}

      {bills.isSuccess && bills.data.length > 0 && (
        <table className="bills-table">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col" className="numeric">
                Amount
              </th>
              <th scope="col">Repeats</th>
              <th scope="col">Next due</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {bills.data.map((bill) => (
              <tr key={bill.id} className={bill.is_active ? undefined : "is-archived"}>
                <th scope="row">
                  {bill.name}
                  {bill.autopay && <AutopayMark />}
                  {!bill.is_active && <span className="tag">Archived</span>}
                </th>
                <td className="numeric" data-label="Amount">
                  {formatMoney(bill.amount)}
                </td>
                <td data-label="Repeats">{describeSchedule(bill)}</td>
                <td data-label="Next due">{nextDueText(bill)}</td>
                <td className="actions-cell">
                  <div className="row-actions">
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
                </td>
              </tr>
            ))}
          </tbody>
        </table>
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
