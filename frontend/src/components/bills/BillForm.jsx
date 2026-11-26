import { useId, useState } from "react";
import { changedFields, changesSchedule, emptyForm, formFromBill, toPayload, validateBill } from "../../lib/bills.js";

const REPEAT_OPTIONS = [
  { value: "months", label: "Monthly" },
  { value: "weeks", label: "Weekly" },
  { value: "days", label: "Every few days" },
  { value: "once", label: "Doesn't repeat" },
];
const UNIT_LABELS = { months: "month(s)", weeks: "week(s)", days: "day(s)" };

/** Labelled input with an optional hint and an error message wired up for screen readers. */
function Field({ id, label, hint, error, children }) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={error ? "field has-error" : "field"}>
      <label htmlFor={id}>{label}</label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {hint && (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Add or edit a bill. For a new bill, onSubmit gets the full payload; for an edit, only the fields
 * that changed. Warns before saving a schedule change, because that can remove saved payment statuses.
 */
export default function BillForm({ bill, saving, serverError, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => (bill ? formFromBill(bill) : emptyForm()));
  const [submitted, setSubmitted] = useState(false);
  const prefix = useId();
  const id = (name) => `${prefix}-${name}`;

  const once = form.frequency === "once";
  const errors = submitted ? validateBill(form) : {};
  const changes = bill ? changedFields(bill, form) : null;
  const scheduleWarning = bill && changesSchedule(changes);

  const update = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }));

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(validateBill(form)).length > 0) return;
    if (bill && Object.keys(changes).length === 0) {
      onCancel();
      return;
    }
    onSubmit(bill ? changes : toPayload(form));
  };

  return (
    <form className="bill-form" onSubmit={handleSubmit} noValidate>
      <Field id={id("name")} label="Name" error={errors.name}>
        {(props) => (
          <input {...props} type="text" value={form.name} onChange={update("name")} autoComplete="off" data-autofocus />
        )}
      </Field>

      <Field id={id("amount")} label="Amount" error={errors.amount}>
        {(props) => (
          <div className="input-prefix">
            <span aria-hidden="true">$</span>
            <input {...props} type="text" inputMode="decimal" value={form.amount} onChange={update("amount")} />
          </div>
        )}
      </Field>

      <div className="field-row">
        <Field id={id("frequency")} label="Repeats">
          {(props) => (
            <select {...props} value={form.frequency} onChange={update("frequency")}>
              {REPEAT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        {!once && (
          <Field
            id={id("interval")}
            label={`Every how many ${UNIT_LABELS[form.frequency]}?`}
            error={errors.interval_count}
          >
            {(props) => (
              <input
                {...props}
                type="number"
                min="1"
                max="366"
                step="1"
                value={form.interval_count}
                onChange={update("interval_count")}
              />
            )}
          </Field>
        )}
      </div>

      <div className="field-row">
        <Field id={id("anchor")} label={once ? "Due date" : "First due date"} error={errors.anchor_date}>
          {(props) => <input {...props} type="date" value={form.anchor_date} onChange={update("anchor_date")} />}
        </Field>
        {!once && (
          <Field
            id={id("until")}
            label="Last due date (optional)"
            hint="Leave blank if it doesn't end."
            error={errors.until_date}
          >
            {(props) => <input {...props} type="date" value={form.until_date} onChange={update("until_date")} />}
          </Field>
        )}
      </div>

      {scheduleWarning && (
        <p className="form-warning" role="status">
          Changing when this bill is due removes saved payment statuses for dates that are no longer on its
          schedule.
        </p>
      )}
      {serverError && (
        <p className="form-error" role="alert">
          Couldn't save: {serverError}
        </p>
      )}

      <div className="form-actions">
        <button type="button" className="button" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button button-primary" disabled={saving}>
          {saving ? "Saving…" : bill ? "Save changes" : "Add bill"}
        </button>
      </div>
    </form>
  );
}
