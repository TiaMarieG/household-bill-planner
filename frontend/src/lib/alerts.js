import { formatMoney } from "./format.js";
import { sumMoney } from "./money.js";

export const BASE_TITLE = "Household Bill Planner";

/** Number of bills that still need paying: overdue plus due soon. */
export function urgentCount(alerts) {
  return alerts.overdue.length + alerts.due_soon.length;
}

/** Whether there is anything to show at all. */
export function hasAlerts(alerts) {
  return urgentCount(alerts) + alerts.pending.length > 0;
}

/** "1 bill" / "3 bills" style counts. */
function count(n, singular, plural) {
  return `${n} ${n === 1 ? singular : plural}`;
}

/** One short phrase per non-empty alert group, each with the group's total, for the banner's summary line. */
export function alertPhrases(alerts) {
  const total = (items) => formatMoney(sumMoney(items.map((item) => item.amount)));
  const phrases = [];
  if (alerts.overdue.length > 0) {
    phrases.push(`${count(alerts.overdue.length, "bill", "bills")} overdue (${total(alerts.overdue)})`);
  }
  if (alerts.due_soon.length > 0) {
    const days = count(alerts.due_soon_days, "day", "days");
    phrases.push(`${count(alerts.due_soon.length, "bill", "bills")} due within ${days} (${total(alerts.due_soon)})`);
  }
  if (alerts.pending.length > 0) {
    phrases.push(
      `${count(alerts.pending.length, "payment", "payments")} not yet withdrawn (${total(alerts.pending)})`
    );
  }
  return phrases;
}

/** Browser tab title, prefixed with the number of bills that still need paying. */
export function pageTitle(urgent) {
  return urgent > 0 ? `(${urgent}) ${BASE_TITLE}` : BASE_TITLE;
}
