/** The end of a form: the save error, if any, then Cancel and the submit button. */
export default function FormActions({ error, saving, submitLabel, onCancel }) {
  return (
    <>
      {error && (
        <p className="form-error" role="alert">
          Couldn't save: {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="button" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button button-primary" disabled={saving}>
          {saving ? "Saving…" : submitLabel}
        </button>
      </div>
    </>
  );
}
