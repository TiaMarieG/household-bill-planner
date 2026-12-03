import { useState } from "react";
import Modal from "../Modal.jsx";
import BalanceForm from "./BalanceForm.jsx";

/** Button that opens the bank balance form in a dialog; labelled "Enter balance" until there is one. */
export default function UpdateBalanceButton({ hasBalance, primary = false, small = false, today, earners }) {
  const [editing, setEditing] = useState(false);
  const classes = ["button", primary && "button-primary", small && "button-small"].filter(Boolean).join(" ");

  return (
    <>
      <button type="button" className={classes} onClick={() => setEditing(true)}>
        {hasBalance ? "Update balance" : "Enter balance"}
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
    </>
  );
}
