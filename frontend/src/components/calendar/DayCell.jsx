import { isStatusClick, occurrenceState } from "../../lib/calendar.js";
import { formatCompactMoney, formatLongDate, formatMoney } from "../../lib/format.js";
import { sumMoney } from "../../lib/money.js";
import AutopayMark from "../AutopayMark.jsx";
import StatusIcon from "./StatusIcon.jsx";

export const MAX_VISIBLE_BILLS = 3;

/** Screen-reader summary of a day, e.g. "Sunday, November 1: 6 bills, $2,045.60, 1 overdue, payday for Alex". */
function describeDay(iso, bills, paidPeople, today, inWeek) {
  const details = [];
  if (bills.length > 0) {
    details.push(`${bills.length} ${bills.length === 1 ? "bill" : "bills"}`);
    details.push(formatMoney(sumMoney(bills.map((bill) => bill.amount))));
    const overdue = bills.filter((bill) => occurrenceState(bill, today) === "overdue").length;
    if (overdue > 0) details.push(`${overdue} overdue`);
  }
  if (paidPeople.length > 0) details.push(`payday for ${paidPeople.join(" and ")}`);
  if (iso === today) details.push("today");
  if (inWeek) details.push("in the week you chose");
  const date = formatLongDate(iso);
  return details.length > 0 ? `${date}: ${details.join(", ")}` : date;
}

/**
 * One day in the month grid: date band, payday marker, up to three bills as status-colored bars, and "+N more".
 * A click opens the day; Alt, Ctrl or Cmd + click on a bar moves that bill to its next status (Shift goes back).
 * onLeave tells the page when the pointer leaves, so it can stop holding the bars in place for repeated clicks.
 */
export default function DayCell({
  iso,
  inMonth,
  bills,
  paidPeople,
  today,
  inWeek = false,
  onOpen,
  onCycle,
  onLeave,
  savingKey,
  ref,
}) {
  const visible = bills.slice(0, MAX_VISIBLE_BILLS);
  const hidden = bills.length - visible.length;
  const classes = ["day-cell", !inMonth && "is-outside", iso === today && "is-today"].filter(Boolean).join(" ");

  const handleClick = (event) => {
    const bar = event.target.closest?.("[data-bill-index]");
    if (bar && onCycle && isStatusClick(event)) {
      event.preventDefault();
      onCycle(visible[Number(bar.dataset.billIndex)], event.shiftKey);
      return;
    }
    onOpen(iso);
  };

  return (
    <button
      ref={ref}
      type="button"
      className={classes}
      onClick={handleClick}
      onPointerLeave={() => onLeave?.(iso)}
      aria-label={describeDay(iso, bills, paidPeople, today, inWeek)}
    >
      <span className="day-header" aria-hidden="true">
        <span className="day-number">{Number(iso.slice(8))}</span>
        {paidPeople.length > 0 && <span className="payday-tag">Payday</span>}
      </span>
      <span className="day-bills" aria-hidden="true">
        {visible.map((bill, index) => {
          const state = occurrenceState(bill, today);
          const saving = savingKey === `${bill.bill_id}-${bill.due_date}`;
          return (
            <span
              key={bill.bill_id}
              className={[
                "day-bill",
                `bill-${state}`,
                bill.savings_goal_id && state === "due" && "is-savings",
                saving && "is-saving",
              ]
                .filter(Boolean)
                .join(" ")}
              data-bill-index={index}
            >
              {state === "overdue" && <StatusIcon state={state} />}
              <span className="day-bill-name">{bill.name}</span>
              {bill.autopay && <AutopayMark decorative />}
              <span className="day-bill-amount">{formatCompactMoney(bill.amount)}</span>
            </span>
          );
        })}
        {hidden > 0 && <span className="day-more">+{hidden} more</span>}
      </span>
    </button>
  );
}
