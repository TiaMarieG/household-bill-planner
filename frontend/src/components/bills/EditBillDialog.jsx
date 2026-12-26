import { useId, useState } from "react";
import { useAdjustOccurrence, useBill, useUpdateBill } from "../../api/hooks.js";
import Modal from "../Modal.jsx";
import BillForm from "./BillForm.jsx";
import OneDateForm from "./OneDateForm.jsx";
import "./BillsPanel.css";

const SCOPES = [
  { value: "one", label: "Only this date" },
  { value: "every", label: "Every date" },
];

/**
 * Edit a bill from one of its due dates: only that date's amount and day (the starting choice), or the whole
 * bill. A bill that doesn't repeat has just the one form. Loads the full bill first, and closes once saved.
 */
export default function EditBillDialog({ occurrence, onClose }) {
  const [scope, setScope] = useState("one");
  const scopeName = useId();
  const bill = useBill(occurrence.bill_id);
  const updateBill = useUpdateBill();
  const adjust = useAdjustOccurrence();
  const repeats = bill.isSuccess && bill.data.frequency !== "once";
  const onSaved = { onSuccess: onClose };

  return (
    <Modal title={`Edit ${occurrence.name}`} onClose={onClose}>
      {bill.isPending && <p className="muted">Loading…</p>}
      {bill.isError && (
        <div className="form-error" role="alert">
          <p>Couldn't load the bill: {bill.error.message}</p>
          <button type="button" className="button" onClick={() => bill.refetch()}>
            Try again
          </button>
        </div>
      )}
      {repeats && (
        <fieldset className="scope-choice">
          <legend className="visually-hidden">What to change</legend>
          {SCOPES.map((option) => (
            <label key={option.value} className={scope === option.value ? "is-selected" : undefined}>
              <input
                type="radio"
                name={scopeName}
                value={option.value}
                checked={scope === option.value}
                onChange={() => setScope(option.value)}
              />
              {option.label}
            </label>
          ))}
        </fieldset>
      )}
      {repeats && scope === "one" && (
        <OneDateForm
          bill={bill.data}
          occurrence={occurrence}
          saving={adjust.isPending}
          serverError={adjust.error?.message}
          onSubmit={(changes) => adjust.mutate({ occurrence, changes }, onSaved)}
          onCancel={onClose}
        />
      )}
      {bill.isSuccess && (!repeats || scope === "every") && (
        <>
          <p className="form-note">
            {repeats
              ? "Changes every unpaid due date. Dates already paid or processing stay as they were."
              : "This is a one-time bill, so this is its only due date."}
          </p>
          <BillForm
            bill={bill.data}
            saving={updateBill.isPending}
            serverError={updateBill.error?.message}
            onSubmit={(changes) => updateBill.mutate({ id: bill.data.id, changes }, onSaved)}
            onCancel={onClose}
          />
        </>
      )}
    </Modal>
  );
}
