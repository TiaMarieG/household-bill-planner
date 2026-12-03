import { formatMoney } from "../../lib/format.js";
import { monthlyFromTransfer, scaledTransfer } from "../../lib/weeks.js";

/** "every week" or "every 2 weeks". */
function every(weeks) {
  return weeks === 1 ? "every week" : `every ${weeks} weeks`;
}

/**
 * Shown when paydays change spacing and there are savings transfers: keep about the same going in each
 * month (each transfer scales), or keep each transfer's amount (the monthly total changes).
 */
export default function SavingsSpacingChoice({ name, goals, oldWeeks, newWeeks, value, onChange }) {
  const options = [
    {
      value: "per_month",
      label: "Keep about the same each month",
      detail: goals.map((goal) => `${goal.name}: ${formatMoney(scaledTransfer(goal.per_payday, oldWeeks, newWeeks))} each`),
    },
    {
      value: "per_transfer",
      label: "Keep each transfer's amount",
      detail: goals.map(
        (goal) =>
          `${goal.name}: about ${formatMoney(monthlyFromTransfer(goal.per_payday, newWeeks))} a month instead of ${formatMoney(
            monthlyFromTransfer(goal.per_payday, oldWeeks)
          )}`
      ),
    },
  ];

  return (
    <fieldset className="option-list savings-spacing">
      <legend>
        Savings transfers will come {every(newWeeks)} instead of {every(oldWeeks)}
      </legend>
      {options.map((option) => (
        <label key={option.value} className={value === option.value ? "option is-chosen" : "option"}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          <span>
            <span className="option-label">{option.label}</span>
            {option.detail.map((line) => (
              <span key={line} className="option-detail">
                {line}
              </span>
            ))}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
