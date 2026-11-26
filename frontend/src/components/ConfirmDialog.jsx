import Modal from "./Modal.jsx";

/**
 * Confirmation step for a destructive action. `actions` lists the buttons after Cancel, e.g. a safer
 * alternative and the destructive choice; the danger button is styled as such.
 */
export default function ConfirmDialog({ title, children, actions, busy, error, onCancel }) {
  return (
    <Modal title={title} onClose={onCancel} className="confirm-dialog">
      <div className="confirm-body">{children}</div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="button" onClick={onCancel} disabled={busy} data-autofocus>
          Cancel
        </button>
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            className={action.danger ? "button button-danger" : "button"}
            onClick={action.onClick}
            disabled={busy}
          >
            {action.label}
          </button>
        ))}
      </div>
    </Modal>
  );
}
