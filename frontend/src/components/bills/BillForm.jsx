import { useId, useState } from "react";
import {
  SCHEDULE_PRESETS,
  changedFields,
  changesSchedule,
  emptyForm,
  formFromBill,
  matchingPreset,
  toPayload,
  validateBill,
} from "../../lib/bills.js";
import Field from "../Field.jsx";
import FormActions from "../FormActions.jsx";
import MoneyInput from "../MoneyInput.jsx";

const CUSTOM = "custom";
const CUSTOM_UNITS = [
  { value: "days", label: "days" },
  { value: "weeks", label: "weeks" },
  { value: "months", label: "months" },
];

/**
 * Add or edit a bill. For a new bill, onSubmit gets the full payload; for an edit, only the fields
 * that changed. A schedule change says what happens to dates already paid and to one-off changes.
 * A savings transfer's schedule follows the household payday, so its schedule fields are replaced by a note.
 */
export default function BillForm({ bill, saving, serverError, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => (bill ? formFromBill(bill) : emptyForm()));
  const [submitted, setSubmitted] = useState(false);
  const [custom, setCustom] = useState(
    () => bill !== null && bill !== undefined && matchingPreset(bill.frequency, bill.interval_count) === null
  );
  const prefix = useId();
  const id = (name) => `${prefix}-${name}`;

  const once = form.frequency === "once";
  const transfer = Boolean(bill?.savings_goal_id);
  const errors = submitted ? validateBill(form) : {};
  const changes = bill ? changedFields(bill, form) : null;
  const scheduleWarning = bill && changesSchedule(changes);

  const update = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }));
  const selectedRepeat = custom ? CUSTOM : (matchingPreset(form.frequency, form.interval_count)?.id ?? CUSTOM);

  const chooseRepeat = (event) => {
    const choice = event.target.value;
    if (choice === CUSTOM) {
      setCustom(true);
      if (form.frequency === "once") setForm((previous) => ({ ...previous, frequency: "months", interval_count: "1" }));
      return;
    }
    setCustom(false);
    const preset = SCHEDULE_PRESETS.find((option) => option.id === choice);
    if (matchingPreset(form.frequency, form.interval_count)?.id === preset.id) return;
    setForm((previous) => ({ ...previous, frequency: preset.frequency, interval_count: String(preset.interval) }));
  };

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
        {(props) => <MoneyInput {...props} value={form.amount} onChange={update("amount")} />}
      </Field>

      {transfer ? (
        <p className="form-note">
          Goes in every payday. It follows the day your weeks start on in Settings, so its schedule can't be
          changed here. Change the amount here or on the Savings tab.
        </p>
      ) : (
        <>
        <Field id={id("repeats")} label="Repeats">
          {(props) => (
            <select {...props} value={selectedRepeat} onChange={chooseRepeat}>
              {SCHEDULE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
              <option value={CUSTOM}>Custom…</option>
            </select>
          )}
        </Field>

        {selectedRepeat === CUSTOM && (
          <fieldset className="custom-repeat">
            <legend>Repeats every</legend>
            <div className="field-row">
              <Field id={id("interval")} label="Number" error={errors.interval_count}>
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
              <Field id={id("unit")} label="Unit">
                {(props) => (
                  <select {...props} value={form.frequency} onChange={update("frequency")}>
                    {CUSTOM_UNITS.map((unit) => (
                      <option key={unit.value} value={unit.value}>
                        {unit.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
          </fieldset>
        )}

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
        </>
      )}

      <div className="checkbox-field">
        <label className="checkbox">
          <input
            type="checkbox"
            checked={form.autopay}
            onChange={(event) => setForm((previous) => ({ ...previous, autopay: event.target.checked }))}
            aria-describedby={id("autopay-hint")}
          />
          Autopay
        </label>
        <p id={id("autopay-hint")} className="field-hint">
          Paid automatically from your bank. Each due date shows as “Scheduled” until the day it's due, then
          “Processing” until you mark it cleared once the money has left your account. It never shows as overdue.
        </p>
      </div>

      <Field
        id={id("payment-url")}
        label="Payment site (optional)"
        hint="Adds a Pay button that opens it. Use the site's sign-in or payment page, and never include a password."
        error={errors.payment_url}
      >
        {(props) => (
          <input
            {...props}
            type="text"
            inputMode="url"
            value={form.payment_url}
            onChange={update("payment_url")}
            placeholder="https://"
            autoComplete="off"
          />
        )}
      </Field>

      {scheduleWarning && (
        <p className="form-warning" role="status">
          Dates already paid or processing stay where they are. One-off changes to unpaid dates that are no longer
          on the schedule are removed.
        </p>
      )}
      <FormActions error={serverError} saving={saving} submitLabel={bill ? "Save changes" : "Add bill"} onCancel={onCancel} />
    </form>
  );
}
