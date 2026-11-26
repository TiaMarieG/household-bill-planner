import { weekday } from "./calendar.js";
import { parseISODate } from "./format.js";

const WEEKDAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const SCHEDULE_FIELDS = ["frequency", "interval_count", "anchor_date", "until_date"];
const AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

export const FREQUENCY_UNITS = { days: "days", weeks: "weeks", months: "months" };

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

/** Plain-English schedule, e.g. "Monthly on the 1st", "Every 28 days", "Every 2 weeks on Fridays". */
export function describeSchedule(bill) {
  if (bill.frequency === "once") return `One time on ${shortDate(bill.anchor_date)}`;

  const n = bill.interval_count;
  let text;
  if (bill.frequency === "months") {
    const day = Number(bill.anchor_date.slice(8));
    const on = `on the ${ordinal(day)}${day > 28 ? " (or last day)" : ""}`;
    text = n === 1 ? `Monthly ${on}` : `Every ${n} months ${on}`;
  } else if (bill.frequency === "weeks") {
    const on = `on ${WEEKDAY_NAMES[weekday(bill.anchor_date)]}`;
    text = n === 1 ? `Weekly ${on}` : `Every ${n} weeks ${on}`;
  } else {
    text = n === 1 ? "Daily" : `Every ${n} days`;
  }
  return bill.until_date ? `${text} until ${shortDate(bill.until_date)}` : text;
}

/** Empty form for a new bill. */
export function emptyForm() {
  return { name: "", amount: "", frequency: "months", interval_count: "1", anchor_date: "", until_date: "" };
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
  };
}

/** Field-by-field validation messages, mirroring the API's rules; an empty object means valid. */
export function validateBill(form) {
  const errors = {};
  const name = form.name.trim();
  if (!name) errors.name = "Enter a name.";
  else if (name.length > 100) errors.name = "Use 100 characters or fewer.";

  const amount = form.amount.trim().replace(/^\$/, "");
  if (!AMOUNT_PATTERN.test(amount)) errors.amount = "Enter an amount like 85 or 85.50.";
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
  return errors;
}

/** API body for a bill from valid form values. */
export function toPayload(form) {
  const once = form.frequency === "once";
  return {
    name: form.name.trim(),
    amount: form.amount.trim().replace(/^\$/, ""),
    frequency: form.frequency,
    interval_count: once ? 1 : Number(form.interval_count),
    anchor_date: form.anchor_date,
    until_date: once || !form.until_date ? null : form.until_date,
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
