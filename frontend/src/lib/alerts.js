import { formatDate, formatMoney } from "./format.js";
import { sumMoney } from "./money.js";

export const BASE_TITLE = "Household Bill Planner";

/** Bills someone still has to pay by hand: overdue, plus non-autopay bills left this pay period. */
export function urgentCount(alerts) {
  return alerts.overdue.length + alerts.left_this_period.filter((item) => !item.autopay).length;
}

/** Whether there is anything to show at all. */
export function hasAlerts(alerts) {
  return alerts.overdue.length + alerts.left_this_period.length + alerts.pending.length > 0;
}

/** Banner color: red for anything overdue, neutral for bills still to come this period, purple for processing only. */
export function alertTone(alerts) {
  if (alerts.overdue.length > 0) return "is-urgent";
  if (alerts.left_this_period.length > 0) return "is-upcoming";
  if (alerts.pending.length > 0) return "is-pending";
  return "is-clear";
}

/** Heading for the bills still due before the period ends, e.g. "Left this pay period (through Dec 3)". */
export function leftTitle(alerts) {
  const through = formatDate(alerts.period_end);
  return alerts.is_pay_period ? `Left this pay period (through ${through})` : `Due by ${through}`;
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
  if (alerts.left_this_period.length > 0) {
    const bills = count(alerts.left_this_period.length, "bill", "bills");
    const when = alerts.is_pay_period ? "left this pay period" : `due by ${formatDate(alerts.period_end)}`;
    phrases.push(`${bills} ${when} (${total(alerts.left_this_period)})`);
  }
  if (alerts.pending.length > 0) {
    phrases.push(
      `${count(alerts.pending.length, "payment", "payments")} processing (${total(alerts.pending)})`
    );
  }
  return phrases;
}

/** Browser tab title, prefixed with the number of bills that still need paying. */
export function pageTitle(urgent) {
  return urgent > 0 ? `(${urgent}) ${BASE_TITLE}` : BASE_TITLE;
}
