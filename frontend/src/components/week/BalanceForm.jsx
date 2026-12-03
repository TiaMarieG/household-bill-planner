import { useId, useState } from "react";
import { useRecordBalance } from "../../api/hooks.js";
import { formatDate } from "../../lib/format.js";
import { balancePayload, peoplePaidOn, validateBalance } from "../../lib/week.js";
import Field from "../Field.jsx";

/** Enter a bank balance; on a payday it asks whether that day's pay is already included. */
export default function BalanceForm({ earners, today, onDone, onCancel }) {
  const [amount, setAmount] = useState("");
  const [asOfDate, setAsOfDate] = useState(today);
  const [includesPay, setIncludesPay] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const record = useRecordBalance();
  const prefix = useId();

  const paidPeople = peoplePaidOn(earners, asOfDate);
  const values = { amount, asOfDate, includesPay, paidPeople };
  const errors = submitted ? validateBalance(values, today) : {};
  const whosePay = paidPeople.join(" and ");
  const whichPay = asOfDate === today ? "today's pay" : `the pay from ${formatDate(asOfDate)}`;

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(validateBalance(values, today)).length > 0) return;
    record.mutate(balancePayload(values), { onSuccess: onDone });
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Field
        id={`${prefix}-amount`}
        label="Current bank balance"
        hint="What your bank shows right now. Use a minus sign if overdrawn. Mark bills that have already left your account as Paid – cleared first, so they aren't taken off twice."
        error={errors.amount}
      >
        {(props) => (
          <div className="input-prefix">
            <span aria-hidden="true">$</span>
            <input
              {...props}
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              data-autofocus
            />
          </div>
        )}
      </Field>
      <Field id={`${prefix}-date`} label="As of" error={errors.asOfDate}>
        {(props) => (
          <input
            {...props}
            type="date"
            value={asOfDate}
            onChange={(event) => {
              setAsOfDate(event.target.value);
              setIncludesPay(null);
            }}
          />
        )}
      </Field>

      {paidPeople.length > 0 && (
        <fieldset className={errors.includesPay ? "choice-group stacked has-error" : "choice-group stacked"}>
          <legend>
            Is {whichPay} for {whosePay} already in this balance?
          </legend>
          {[
            [true, "Yes, it's included"],
            [false, "No, not yet"],
          ].map(([value, label]) => (
            <label key={label}>
              <input
                type="radio"
                name={`${prefix}-includes-pay`}
                checked={includesPay === value}
                onChange={() => setIncludesPay(value)}
              />
              {label}
            </label>
          ))}
          {errors.includesPay && <p className="field-error">{errors.includesPay}</p>}
        </fieldset>
      )}

      {record.isError && (
        <p className="form-error" role="alert">
          Couldn't save: {record.error.message}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="button" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button button-primary" disabled={record.isPending}>
          {record.isPending ? "Saving…" : "Save balance"}
        </button>
      </div>
    </form>
  );
}
