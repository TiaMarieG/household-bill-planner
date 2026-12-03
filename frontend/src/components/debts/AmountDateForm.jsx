import { useId, useState } from "react";
import { normalizeMoneyInput } from "../../lib/money.js";
import Field from "../Field.jsx";

const AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

/**
 * An amount and a date, used for a new statement balance and for a payment. allowZero accepts $0 (a
 * statement can show a paid-off card); initialAmount pre-fills a suggested amount; onSubmit gets
 * { amount, date } with the amount cleaned up.
 */
export default function AmountDateForm({
  amountLabel,
  dateLabel,
  hint,
  allowZero,
  submitLabel,
  today,
  saving,
  serverError,
  initialAmount = "",
  onSubmit,
  onCancel,
}) {
  const [amount, setAmount] = useState(initialAmount);
  const [date, setDate] = useState(today);
  const [submitted, setSubmitted] = useState(false);
  const prefix = useId();

  const cleaned = normalizeMoneyInput(amount);
  const errors = {};
  if (!AMOUNT_PATTERN.test(cleaned) || (!allowZero && Number(cleaned) === 0)) errors.amount = "Enter an amount, like 1,250.00.";
  if (!date) errors.date = "Enter a date.";
  else if (date > today) errors.date = "The date can't be in the future.";
  const shown = submitted ? errors : {};

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length === 0) onSubmit({ amount: cleaned, date });
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Field id={`${prefix}-amount`} label={amountLabel} hint={hint} error={shown.amount}>
        {(props) => (
          <div className="input-prefix">
            <span aria-hidden="true">$</span>
            <input {...props} type="text" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} data-autofocus />
          </div>
        )}
      </Field>
      <Field id={`${prefix}-date`} label={dateLabel} error={shown.date}>
        {(props) => <input {...props} type="date" value={date} max={today} onChange={(event) => setDate(event.target.value)} />}
      </Field>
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
          {saving ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
