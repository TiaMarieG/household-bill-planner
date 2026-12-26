import { ApiError } from "../api/client.js";
import { addDays, dayNumber, paydaysBetween } from "./calendar.js";
import { formatDate, parseISODate } from "./format.js";
import { isMoney, normalizeMoneyInput } from "./money.js";

export const WINDOWS_FETCHED = 13;
export const WEEKS_AHEAD_CHOICES = [4, 6, 8, 12];
export const WEEKS_AHEAD_DEFAULT = 6;
const OLDER_BALANCE_WINDOWS = 7;

/** Windows to ask for so `weeks` weeks can be shown even when the balance was entered up to seven windows ago. */
export function windowsToFetch(weeks) {
  return weeks + OLDER_BALANCE_WINDOWS;
}

/** Rows that cover `weeks` weeks: one per week, or fewer when each window is two or more weeks long. */
export function rowsForWeeks(windows, weeks) {
  const [first] = windows;
  const weeksPerRow = first ? Math.max(1, Math.round((dayNumber(first.end) - dayNumber(first.start) + 1) / 7)) : 1;
  return Math.ceil(weeks / weeksPerRow);
}

/** "week" when each budget window is one week long, or "period" when paydays are two or more weeks apart. */
export function windowWord(windows) {
  const [first] = windows;
  return first && dayNumber(first.end) - dayNumber(first.start) >= 7 ? "period" : "week";
}

/** Index of the window that contains today, the last window if today is past them all, or 0 if before. */
export function currentWindowIndex(windows, todayIso) {
  if (windows.length === 0) return -1;
  const found = windows.findIndex((window) => window.start <= todayIso && todayIso <= window.end);
  if (found !== -1) return found;
  return todayIso < windows[0].start ? 0 : -1;
}

/** "Fri, Nov 27 – Thu, Dec 3". */
export function formatRange(startIso, endIso) {
  return `${formatDate(startIso)} – ${formatDate(endIso)}`;
}

/** Compact date for tables: "Nov 27". */
export function formatShortDate(iso) {
  return parseISODate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** How long ago a date was, in words: "today", "yesterday", "3 days ago", or the date itself after a week. */
export function relativeDay(iso, todayIso) {
  const days = dayNumber(todayIso) - dayNumber(iso);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days > 1 && days < 7) return `${days} days ago`;
  return `on ${formatDate(iso)}`;
}

/** Names of active people paid on a given date. */
export function peoplePaidOn(earners, iso) {
  const isPayday = (earner) => paydaysBetween(earner.anchor_payday, earner.weeks_per_period, iso, iso).length > 0;
  return earners.filter((earner) => earner.is_active && isPayday(earner)).map((earner) => earner.name);
}

/** Field-by-field validation messages for a balance entry; empty means valid. Overdrawn (negative) is allowed. */
export function validateBalance({ amount, asOfDate, includesPay, paidPeople }, todayIso) {
  const errors = {};
  if (!isMoney(normalizeMoneyInput(amount).replace(/^-\s*\$/, "-"), { allowNegative: true })) {
    errors.amount = "Enter the balance like 1840.27, or -42.17 if overdrawn.";
  }
  if (!asOfDate) errors.asOfDate = "Choose a date.";
  else if (asOfDate > addDays(todayIso, 1)) errors.asOfDate = "The date can't be in the future.";
  if (paidPeople.length > 0 && includesPay === null) {
    errors.includesPay = "Choose whether that pay is already in this balance.";
  }
  return errors;
}

/** API body for a balance entry; the payday answer is only sent when the date is a payday. */
export function balancePayload({ amount, asOfDate, includesPay, paidPeople }) {
  return {
    amount: normalizeMoneyInput(amount).replace(/^-\s*\$/, "-"),
    as_of_date: asOfDate,
    includes_same_day_pay: paidPeople.length > 0 ? includesPay : null,
  };
}

/** What the summary endpoint's 409 means: setup is missing settings, or no balance has been entered. */
export function missingSetup(error) {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  return error.message.toLowerCase().includes("balance") ? "balance" : "settings";
}

/** Whether a payday-to-payday window shares any day with the visible calendar grid. */
export function windowOverlaps(window, startIso, endIso) {
  return window.start <= endIso && window.end >= startIso;
}
