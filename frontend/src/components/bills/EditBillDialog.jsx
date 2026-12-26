import { useBill, useUpdateBill } from "../../api/hooks.js";
import Modal from "../Modal.jsx";
import BillForm from "./BillForm.jsx";

/** Edit one bill from wherever one of its due dates is shown; loads the full bill first, and closes once saved. */
export default function EditBillDialog({ billId, name, onClose }) {
  const bill = useBill(billId);
  const updateBill = useUpdateBill();

  return (
    <Modal title={`Edit ${name}`} onClose={onClose}>
      {bill.isPending && <p className="muted">Loading…</p>}
      {bill.isError && (
        <div className="form-error" role="alert">
          <p>Couldn't load the bill: {bill.error.message}</p>
          <button type="button" className="button" onClick={() => bill.refetch()}>
            Try again
          </button>
        </div>
      )}
      {bill.isSuccess && (
        <>
          {bill.data.frequency !== "once" && (
            <p className="form-note">Changes apply to every due date of this bill, not only this day.</p>
          )}
          <BillForm
            bill={bill.data}
            saving={updateBill.isPending}
            serverError={updateBill.error?.message}
            onSubmit={(changes) => updateBill.mutate({ id: billId, changes }, { onSuccess: onClose })}
            onCancel={onClose}
          />
        </>
      )}
    </Modal>
  );
}
