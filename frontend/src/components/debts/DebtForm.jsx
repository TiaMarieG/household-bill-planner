import { useId, useState } from "react";
import { MONTHS, debtPayload, emptyDebtForm, formFromDebt, validateDebt } from "../../lib/debts.js";
import Field from "../Field.jsx";

/** A text field with a "$" in front, for money. */
function MoneyInput({ value, onChange, ...props }) {
  return (
    <div className="input-prefix">
      <span aria-hidden="true">$</span>
      <input {...props} type="text" inputMode="decimal" value={value} onChange={onChange} />
    </div>
  );
}

/**
 * Add or edit a debt. Card-only fields (annual fee, credit limit) show for cards, and the payments-start
 * date for loans. A new debt also asks for its latest statement balance; later balances are entered with
 * "Update balance". bills are the bills that can be linked: those not already paying another debt.
 */
export default function DebtForm({ debt, bills, today, saving, serverError, onSubmit, onCancel }) {
  const isNew = !debt;
  const [form, setForm] = useState(() => (isNew ? emptyDebtForm(today) : formFromDebt(debt)));
  const [submitted, setSubmitted] = useState(false);
  const prefix = useId();
  const id = (name) => `${prefix}-${name}`;
  const card = form.kind === "credit_card";
  const errors = submitted ? validateDebt(form, { isNew, todayIso: today }) : {};

  const update = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }));

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(validateDebt(form, { isNew, todayIso: today })).length > 0) return;
    onSubmit(debtPayload(form, { isNew }));
  };

  return (
    <form className="debt-form" onSubmit={handleSubmit} noValidate>
      <Field id={id("name")} label="Name" error={errors.name}>
        {(props) => (
          <input {...props} type="text" value={form.name} onChange={update("name")} autoComplete="off" data-autofocus />
        )}
      </Field>

      <fieldset className="kind-choice">
        <legend>Kind</legend>
        {[
          ["credit_card", "Credit card"],
          ["loan", "Loan"],
        ].map(([value, label]) => (
          <label key={value} className="checkbox">
            <input type="radio" name={id("kind")} value={value} checked={form.kind === value} onChange={update("kind")} />
            {label}
          </label>
        ))}
      </fieldset>

      <div className="field-row">
        <Field id={id("apr")} label="APR" hint="Interest rate per year, from the statement." error={errors.apr}>
          {(props) => (
            <div className="input-suffix">
              <input {...props} type="text" inputMode="decimal" value={form.apr} onChange={update("apr")} />
              <span aria-hidden="true">%</span>
            </div>
          )}
        </Field>
        {isNew && (
          <Field id={id("balance")} label="Balance" hint="From your latest statement." error={errors.balance}>
            {(props) => <MoneyInput {...props} value={form.balance} onChange={update("balance")} />}
          </Field>
        )}
      </div>

      {isNew && (
        <Field id={id("balance-as-of")} label="Statement date" error={errors.balanceAsOf}>
          {(props) => <input {...props} type="date" value={form.balanceAsOf} max={today} onChange={update("balanceAsOf")} />}
        </Field>
      )}

      <Field
        id={id("bill")}
        label="Paid by bill"
        hint="Marking this bill Paid – cleared counts as a payment, and its amount is the monthly payment."
      >
        {(props) => (
          <select {...props} value={form.billId} onChange={update("billId")}>
            <option value="">None</option>
            {bills.map((bill) => (
              <option key={bill.id} value={bill.id}>
                {bill.name}
              </option>
            ))}
          </select>
        )}
      </Field>

      {card ? (
        <>
          <div className="field-row">
            <Field id={id("fee")} label="Annual fee (optional)" error={errors.annualFee}>
              {(props) => <MoneyInput {...props} value={form.annualFee} onChange={update("annualFee")} />}
            </Field>
            <Field id={id("fee-month")} label="Fee posts in" error={errors.annualFeeMonth}>
              {(props) => (
                <select {...props} value={form.annualFeeMonth} onChange={update("annualFeeMonth")}>
                  <option value="">No fee</option>
                  {MONTHS.map((month, index) => (
                    <option key={month} value={index + 1}>
                      {month}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          <Field
            id={id("limit")}
            label="Credit limit (optional)"
            hint="Shows how much of the limit is in use, which matters if you close a card."
            error={errors.creditLimit}
          >
            {(props) => <MoneyInput {...props} value={form.creditLimit} onChange={update("creditLimit")} />}
          </Field>
        </>
      ) : (
        <Field
          id={id("payments-start")}
          label="Payments start (optional)"
          hint="For a loan not in repayment yet, like a student loan in its grace period."
        >
          {(props) => <input {...props} type="date" value={form.paymentsStart} onChange={update("paymentsStart")} />}
        </Field>
      )}

      <Field
        id={id("original")}
        label="Original amount (optional)"
        hint="What it started at, to show how much is paid off."
        error={errors.originalBalance}
      >
        {(props) => <MoneyInput {...props} value={form.originalBalance} onChange={update("originalBalance")} />}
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
          {saving ? "Saving…" : isNew ? "Add debt" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
