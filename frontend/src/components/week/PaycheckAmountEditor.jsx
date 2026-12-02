import { useId, useState } from "react";
import { useSetPaycheckAmount } from "../../api/hooks.js";
import { formatMoney } from "../../lib/format.js";
import { normalizeMoneyInput } from "../../lib/money.js";

const AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;

/** Problem with a typed take-home amount, or null when it can be saved (zero is allowed for a week off). */
export function validateTakeHome(text) {
  const amount = normalizeMoneyInput(text);
  if (amount === "") return null;
  return AMOUNT.test(amount) ? null : "Enter an amount like 640 or 642.18.";
}

/** Take-home amount for one paycheck: blank uses the calculated estimate; a typed amount replaces it. */
export default function PaycheckAmountEditor({ earnerId, payday, net, calculatedNet, overridden }) {
  const [value, setValue] = useState(overridden ? String(Number(net).toFixed(2)) : "");
  const setAmount = useSetPaycheckAmount();
  const id = useId();

  const amount = normalizeMoneyInput(value);
  const error = validateTakeHome(value);
  const changed = amount !== "" && (!overridden || Number(amount) !== Number(net));

  const save = (event) => {
    event.preventDefault();
    if (error || !changed) return;
    setAmount.mutate({ earnerId, payday, net: amount });
  };

  return (
    <form className="hours-editor" onSubmit={save} noValidate>
      <label htmlFor={id}>Take-home this check</label>
      <div className="hours-row">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={value}
          placeholder={formatMoney(calculatedNet)}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
        />
        <button
          type="submit"
          className="button button-small"
          disabled={Boolean(error) || !changed || setAmount.isPending}
        >
          {setAmount.isPending ? "Saving…" : "Save amount"}
        </button>
        {overridden && (
          <button
            type="button"
            className="button button-small"
            disabled={setAmount.isPending}
            onClick={() => setAmount.mutate({ earnerId, payday, net: null })}
          >
            Use calculated
          </button>
        )}
      </div>
      <p id={`${id}-hint`} className="field-hint">
        {overridden
          ? `Calculated from hours and pay: ${formatMoney(calculatedNet)}.`
          : "Estimated from hours and pay. Know the exact amount (a bonus, holiday pay, a short week)? Enter it."}
      </p>
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
      {setAmount.isError && (
        <p className="field-error" role="alert">
          Couldn't save: {setAmount.error.message}
        </p>
      )}
    </form>
  );
}
