import { useId, useState } from "react";
import { addDays } from "../../lib/calendar.js";
import { formatLongDate, formatMoney } from "../../lib/format.js";
import { isMoney, normalizeMoneyInput } from "../../lib/money.js";
import Field from "../Field.jsx";
import FormActions from "../FormActions.jsx";
import MoneyInput from "../MoneyInput.jsx";

const MAX_MOVE_DAYS = 60;

/**
 * Change the amount or day of a single due date and leave the rest of the bill alone. onSubmit gets
 * { amount_override, moved_to }, with null for anything back at the bill's usual. Savings transfers follow
 * payday, so only their amount can change.
 */
export default function OneDateForm({ bill, occurrence, saving, serverError, onSubmit, onCancel }) {
  const scheduled = occurrence.scheduled_date;
  const [amount, setAmount] = useState(occurrence.amount);
  const [date, setDate] = useState(occurrence.due_date);
  const [submitted, setSubmitted] = useState(false);
  const prefix = useId();

  const cleaned = normalizeMoneyInput(amount);
  const earliest = addDays(scheduled, -MAX_MOVE_DAYS);
  const latest = addDays(scheduled, MAX_MOVE_DAYS);
  const errors = {};
  if (!isMoney(cleaned) || Number(cleaned) === 0) errors.amount = "Enter an amount like 85 or 85.50.";
  if (!date) errors.date = "Choose a date.";
  else if (date < earliest || date > latest) errors.date = `Choose a day within ${MAX_MOVE_DAYS} days of the usual one.`;
  const shown = submitted ? errors : {};

  const usual = Number(cleaned) === Number(occurrence.usual_amount) && date === scheduled;

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length > 0) return;
    onSubmit({
      amount_override: Number(cleaned) === Number(occurrence.usual_amount) ? null : cleaned,
      moved_to: date === scheduled ? null : date,
    });
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Field
        id={`${prefix}-amount`}
        label="Amount"
        hint={`Usually ${formatMoney(occurrence.usual_amount)}.`}
        error={shown.amount}
      >
        {(props) => (
          <MoneyInput {...props} value={amount} onChange={(event) => setAmount(event.target.value)} data-autofocus />
        )}
      </Field>
      {bill.savings_goal_id ? (
        <p className="form-note">Savings transfers go in on payday, so the day can't be changed.</p>
      ) : (
        <Field
          id={`${prefix}-date`}
          label="Due date"
          hint={`Usually ${formatLongDate(scheduled)}.`}
          error={shown.date}
        >
          {(props) => (
            <input
              {...props}
              type="date"
              value={date}
              min={earliest}
              max={latest}
              onChange={(event) => setDate(event.target.value)}
            />
          )}
        </Field>
      )}
      {!usual && (
        <button
          type="button"
          className="button button-small back-to-usual"
          onClick={() => {
            setAmount(occurrence.usual_amount);
            setDate(scheduled);
          }}
        >
          Back to usual
        </button>
      )}
      <FormActions error={serverError} saving={saving} submitLabel="Save changes" onCancel={onCancel} />
    </form>
  );
}
