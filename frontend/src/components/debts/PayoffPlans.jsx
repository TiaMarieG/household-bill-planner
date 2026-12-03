import { useId } from "react";
import { ORDERS, formatMonthYear } from "../../lib/debts.js";
import { formatDate, formatMoney } from "../../lib/format.js";
import { CUSHION } from "../../lib/suggest.js";
import { sumMoney, toCents } from "../../lib/money.js";
import Field from "../Field.jsx";

/** Interest plus fees for a plan, in cents. */
function costCents(plan) {
  return toCents(sumMoney([plan.total_interest, plan.total_fees]));
}

/** One line comparing the two orders, or why they come out the same. */
function comparison(plans, extraIsZero) {
  const [first, second] = plans;
  const difference = costCents(first) - costCents(second);
  const sameDate = first.debt_free_on === second.debt_free_on;
  if (difference === 0 && sameDate) {
    return extraIsZero
      ? "Both orders come out the same at these payments: money only moves to the next debt once one is paid off. Add extra per month to see a difference."
      : "Both orders come out the same here.";
  }
  if (difference === 0) return "Both orders cost the same; only the debt-free month differs.";
  const cheaper = difference > 0 ? second : first;
  const label = ORDERS.find((order) => order.id === cheaper.order).short;
  return `Paying the ${label} next saves ${formatMoney((Math.abs(difference) / 100).toFixed(2))} in interest and fees.`;
}

/**
 * What the weekly numbers leave room for: a monthly amount to use as the extra, or a one-time payment to
 * the first debt in order, keeping every coming week above the cushion. Explains when there's no room.
 */
function Suggestion({ suggestion, firstDebtName, onUseMonthly, onPayNow }) {
  const cushion = formatMoney(CUSHION);
  if (suggestion === null) {
    return (
      <p className="muted small suggestion">
        Enter your bank balance on the calendar to get a suggestion from your weekly numbers.
      </p>
    );
  }
  const monthly = Number(suggestion.monthly);
  const oneTime = Number(suggestion.oneTime);
  if (monthly === 0 && oneTime === 0) {
    return (
      <p className="muted small suggestion">
        No room for extra right now: the week of {formatDate(suggestion.lowestWeekStart)} is projected at{" "}
        {formatMoney(suggestion.lowestBalance)}, and {cushion} stays in the bank for bills and surprises.
      </p>
    );
  }
  return (
    <div className="suggestion">
      <p className="small">
        From your weekly numbers, after bills and savings, keeping every week above {cushion} through{" "}
        {formatDate(suggestion.throughDate)}:
      </p>
      <div className="suggestion-actions">
        {monthly > 0 && (
          <button type="button" className="button button-small" onClick={() => onUseMonthly(suggestion.monthly)}>
            Use {formatMoney(suggestion.monthly)} a month
          </button>
        )}
        {oneTime > 0 && firstDebtName && (
          <button type="button" className="button button-small" onClick={() => onPayNow(suggestion.oneTime)}>
            {monthly > 0 ? "Or pay" : "Pay"} {formatMoney(suggestion.oneTime)} toward {firstDebtName} now
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Choose the payoff order and an extra amount each month, with a suggested amount from the weekly
 * numbers; shows each order's total interest, fees and debt-free month side by side.
 */
export default function PayoffPlans({
  plans,
  order,
  onOrderChange,
  extra,
  onExtraChange,
  extraError,
  extraIsZero,
  suggestion,
  firstDebtName,
  onPayNow,
}) {
  const titleId = useId();
  const extraId = useId();
  const ordered = ORDERS.map((option) => plans.find((plan) => plan.order === option.id));

  return (
    <section className="week-card payoff-plans" aria-labelledby={titleId}>
      <h2 id={titleId}>Payoff order</h2>
      <Field
        id={extraId}
        label="Extra per month"
        hint="On top of each debt's own payment. It goes to the first debt in the order, then rolls down the list."
        error={extraError}
      >
        {(props) => (
          <div className="input-prefix extra-input">
            <span aria-hidden="true">$</span>
            <input {...props} type="text" inputMode="decimal" value={extra} onChange={(event) => onExtraChange(event.target.value)} />
          </div>
        )}
      </Field>
      <Suggestion
        suggestion={suggestion}
        firstDebtName={firstDebtName}
        onUseMonthly={onExtraChange}
        onPayNow={onPayNow}
      />

      <fieldset className="plan-choices">
        <legend className="visually-hidden">Payoff order</legend>
        {ordered.map((plan, index) => {
          const option = ORDERS[index];
          const chosen = order === option.id;
          return (
            <label key={option.id} className={chosen ? "plan-choice is-chosen" : "plan-choice"}>
              <input type="radio" name={titleId} value={option.id} checked={chosen} onChange={() => onOrderChange(option.id)} />
              <span className="plan-name">
                {option.label}
                {option.id === "fees_then_balance" && <span className="muted small"> (default)</span>}
              </span>
              <span className="plan-numbers">
                <span>
                  Interest <strong>{formatMoney(plan.total_interest)}</strong>
                </span>
                <span>
                  Fees <strong>{formatMoney(plan.total_fees)}</strong>
                </span>
                <span>
                  Debt-free <strong>{plan.debt_free_on ? formatMonthYear(plan.debt_free_on) : "Not at these payments"}</strong>
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <p className="muted small plan-comparison">{comparison(ordered, extraIsZero)}</p>
    </section>
  );
}
