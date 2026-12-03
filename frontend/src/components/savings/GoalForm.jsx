import { useId, useState } from "react";
import { emptyGoalForm, formFromGoal, goalPayload, validateGoal } from "../../lib/savings.js";
import Field from "../Field.jsx";
import MoneyInput from "../MoneyInput.jsx";

/**
 * Add or edit a savings goal: its name, what moves into it every payday, and an optional target amount
 * and date. A new goal also asks what's in the account now; later balances use "Update balance".
 */
export default function GoalForm({ goal, today, saving, serverError, onSubmit, onCancel }) {
  const isNew = !goal;
  const hasTransfer = isNew || goal.bill_id !== null;
  const [form, setForm] = useState(() => (isNew ? emptyGoalForm(today) : formFromGoal(goal)));
  const [submitted, setSubmitted] = useState(false);
  const prefix = useId();
  const id = (name) => `${prefix}-${name}`;
  const rules = { isNew, todayIso: today, hasTransfer };
  const errors = submitted ? validateGoal(form, rules) : {};
  const update = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }));

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(validateGoal(form, rules)).length > 0) return;
    onSubmit(goalPayload(form, rules));
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Field id={id("name")} label="Name" hint="Like Emergency fund or Vacation." error={errors.name}>
        {(props) => <input {...props} type="text" value={form.name} onChange={update("name")} autoComplete="off" data-autofocus />}
      </Field>

      {hasTransfer ? (
        <Field
          id={id("per-payday")}
          label="Every payday"
          hint="Moved from checking each payday. It shows on the calendar like a bill and comes out of what's left that week."
          error={errors.perPayday}
        >
          {(props) => <MoneyInput {...props} value={form.perPayday} onChange={update("perPayday")} />}
        </Field>
      ) : (
        <p className="form-warning">Its transfer bill was deleted, so nothing moves into it each payday.</p>
      )}

      {isNew && (
        <div className="field-row">
          <Field id={id("balance")} label="In it now" error={errors.balance}>
            {(props) => <MoneyInput {...props} value={form.balance} onChange={update("balance")} />}
          </Field>
          <Field id={id("balance-as-of")} label="As of" error={errors.balanceAsOf}>
            {(props) => <input {...props} type="date" value={form.balanceAsOf} max={today} onChange={update("balanceAsOf")} />}
          </Field>
        </div>
      )}

      <div className="field-row">
        <Field id={id("target")} label="Target (optional)" error={errors.targetAmount}>
          {(props) => <MoneyInput {...props} value={form.targetAmount} onChange={update("targetAmount")} />}
        </Field>
        <Field id={id("target-date")} label="By (optional)" error={errors.targetDate}>
          {(props) => <input {...props} type="date" value={form.targetDate} min={today} onChange={update("targetDate")} />}
        </Field>
      </div>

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
          {saving ? "Saving…" : isNew ? "Add goal" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
