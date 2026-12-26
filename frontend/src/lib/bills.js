import { weekday } from "./calendar.js";
import { parseISODate } from "./format.js";
import { isMoney, normalizeMoneyInput } from "./money.js";

const WEEKDAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const SCHEDULE_FIELDS = ["frequency", "interval_count", "anchor_date", "until_date"];

/** Common schedules offered as one choice; anything else is entered as Custom. */
export const SCHEDULE_PRESETS = [
  { id: "monthly", label: "Monthly", frequency: "months", interval: 1 },
  { id: "every-2-weeks", label: "Every 2 weeks", frequency: "weeks", interval: 2 },
  { id: "every-4-weeks", label: "Every 4 weeks", frequency: "weeks", interval: 4 },
  { id: "every-30-days", label: "Every 30 days", frequency: "days", interval: 30 },
  { id: "quarterly", label: "Quarterly", frequency: "months", interval: 3 },
  { id: "yearly", label: "Yearly", frequency: "months", interval: 12 },
  { id: "weekly", label: "Weekly", frequency: "weeks", interval: 1 },
  { id: "once", label: "Doesn't repeat", frequency: "once", interval: 1 },
];

/** A schedule in its simplest equivalent form: whole weeks of days become weeks (28 days -> 4 weeks). */
function simplest(frequency, interval) {
  if (frequency === "days" && interval % 7 === 0) return { frequency: "weeks", interval: interval / 7 };
  if (frequency === "once") return { frequency, interval: 1 };
  return { frequency, interval };
}

/** The preset matching a frequency and interval (including equivalents such as 28 days), or null for custom. */
export function matchingPreset(frequency, interval) {
  const target = simplest(frequency, Number(interval));
  return (
    SCHEDULE_PRESETS.find((preset) => preset.frequency === target.frequency && preset.interval === target.interval) ??
    null
  );
}

/** "1st", "2nd", "3rd", "11th", "22nd" and so on. */
export function ordinal(n) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th"}`;
}

/** Date in the style "Jun 1, 2027". */
function shortDate(iso) {
  return parseISODate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/**
 * Plain-English schedule, e.g. "Monthly on the 1st", "Quarterly on the 20th", "Yearly on Dec 8",
 * "Every 2 weeks on Fridays", "Every 30 days". Whole weeks of days read as weeks ("Every 4 weeks on ...").
 */
export function describeSchedule(bill) {
  if (bill.frequency === "once") return `One time on ${shortDate(bill.anchor_date)}`;

  const { frequency, interval: n } = simplest(bill.frequency, bill.interval_count);
  let text;
  if (frequency === "months") {
    const day = Number(bill.anchor_date.slice(8));
    const on = `on the ${ordinal(day)}${day > 28 ? " (or last day)" : ""}`;
    const monthDay = parseISODate(bill.anchor_date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    if (n === 12) text = `Yearly on ${monthDay}`;
    else if (n === 3) text = `Quarterly ${on}`;
    else text = n === 1 ? `Monthly ${on}` : `Every ${n} months ${on}`;
  } else if (frequency === "weeks") {
    const on = `on ${WEEKDAY_NAMES[weekday(bill.anchor_date)]}`;
    text = n === 1 ? `Weekly ${on}` : `Every ${n} weeks ${on}`;
  } else {
    text = n === 1 ? "Daily" : `Every ${n} days`;
  }
  return bill.until_date ? `${text} until ${shortDate(bill.until_date)}` : text;
}

/** Typed web address ready to save: trimmed, with https:// added when it was left off. */
function normalizeUrl(text) {
  const url = text.trim();
  return url === "" || /^[a-z][a-z\d+.-]*:/i.test(url) ? url : `https://${url}`;
}

/** What is wrong with a payment site address, mirroring the API's rules, or null when it is fine or blank. */
function urlProblem(text) {
  const url = normalizeUrl(text);
  if (url === "") return null;
  let parsed = null;
  if (URL.canParse(url) && !/\s/.test(url)) parsed = new URL(url);
  if (!parsed || !["http:", "https:"].includes(parsed.protocol)) return "Enter a web address, like https://example.com.";
  if (parsed.username || parsed.password) return "Leave out the username and password.";
  return url.length > 500 ? "Use a shorter address, such as the site's sign-in page." : null;
}

/** Empty form for a new bill. */
export function emptyForm() {
  return {
    name: "",
    amount: "",
    frequency: "months",
    interval_count: "1",
    anchor_date: "",
    until_date: "",
    autopay: false,
    payment_url: "",
  };
}

/** Form values for editing an existing bill. */
export function formFromBill(bill) {
  return {
    name: bill.name,
    amount: bill.amount,
    frequency: bill.frequency,
    interval_count: String(bill.interval_count),
    anchor_date: bill.anchor_date,
    until_date: bill.until_date ?? "",
    autopay: Boolean(bill.autopay),
    payment_url: bill.payment_url ?? "",
  };
}

/** Field-by-field validation messages, mirroring the API's rules; an empty object means valid. */
export function validateBill(form) {
  const errors = {};
  const name = form.name.trim();
  if (!name) errors.name = "Enter a name.";
  else if (name.length > 100) errors.name = "Use 100 characters or fewer.";

  const amount = normalizeMoneyInput(form.amount);
  if (!isMoney(amount)) errors.amount = "Enter an amount like 85 or 85.50.";
  else if (Number(amount) <= 0) errors.amount = "Amount must be more than $0.";

  if (form.frequency !== "once") {
    const interval = Number(form.interval_count);
    if (!Number.isInteger(interval) || interval < 1 || interval > 366) {
      errors.interval_count = "Enter a whole number from 1 to 366.";
    }
  }

  if (!form.anchor_date) errors.anchor_date = "Choose a date.";
  if (form.frequency !== "once" && form.until_date && form.anchor_date && form.until_date < form.anchor_date) {
    errors.until_date = "The last due date can't be before the first.";
  }

  const site = urlProblem(form.payment_url);
  if (site) errors.payment_url = site;
  return errors;
}

/** API body for a bill from valid form values. */
export function toPayload(form) {
  const once = form.frequency === "once";
  return {
    name: form.name.trim(),
    amount: normalizeMoneyInput(form.amount),
    frequency: form.frequency,
    interval_count: once ? 1 : Number(form.interval_count),
    anchor_date: form.anchor_date,
    until_date: once || !form.until_date ? null : form.until_date,
    autopay: form.autopay,
    payment_url: normalizeUrl(form.payment_url) || null,
  };
}

/** Only the fields that differ from the saved bill, so an edit sends exactly what changed. */
export function changedFields(bill, form) {
  const next = toPayload(form);
  const current = toPayload(formFromBill(bill));
  return Object.fromEntries(
    Object.entries(next).filter(([key, value]) =>
      key === "amount" ? Number(value) !== Number(current.amount) : value !== current[key]
    )
  );
}

/** True when an edit changes when the bill is due (which can remove saved payment statuses). */
export function changesSchedule(changes) {
  return SCHEDULE_FIELDS.some((field) => field in changes);
}
