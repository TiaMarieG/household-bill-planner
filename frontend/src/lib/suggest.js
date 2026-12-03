import { dayNumber } from "./calendar.js";
import { toCents } from "./money.js";
import { currentWindowIndex } from "./week.js";

export const CUSHION = "500.00";

/**
 * How much could go to debt without any coming week dropping below the cushion, from the weekly
 * projection (which already takes out bills and savings).
 *
 * oneTime: the lowest projected balance from this week on, minus the cushion, to pay now.
 * monthly: the most that can go every month, spread over the weeks, so that the payments made by each
 * week still leave that week's balance at or above the cushion. Both are whole dollars, rounded down;
 * they're alternatives, since paying one leaves less room for the other. lowest is the tightest week.
 * Returns null without a week containing today.
 */
export function suggestExtra(windows, todayIso, cushion = CUSHION) {
  const current = currentWindowIndex(windows, todayIso);
  if (current === -1) return null;
  const ahead = windows.slice(current);
  const floor = toCents(cushion);
  const balances = ahead.map((window) => toCents(window.remaining));

  const lowestIndex = balances.indexOf(Math.min(...balances));
  const lowest = { week: ahead[lowestIndex], balance: balances[lowestIndex] };
  const oneTime = Math.max(lowest.balance - floor, 0);

  const perWeek = Math.min(...balances.map((balance, index) => (balance - floor) / (index + 1)));
  const weeksPerWindow = (dayNumber(ahead[0].end) - dayNumber(ahead[0].start) + 1) / 7;
  const monthly = Math.max(perWeek, 0) * (52 / 12 / weeksPerWindow);

  const dollars = (cents) => String(Math.floor(cents / 100));
  return {
    oneTime: dollars(oneTime),
    monthly: dollars(monthly),
    lowestWeekStart: lowest.week.start,
    lowestBalance: (lowest.balance / 100).toFixed(2),
    throughDate: ahead.at(-1).end,
  };
}
