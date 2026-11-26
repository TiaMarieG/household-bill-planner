import { addDays, weekday } from "./calendar.js";
import { formatMoney } from "./format.js";
import { normalizeMoneyInput, toCents } from "./money.js";

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SCHEDULE_FIELDS = ["anchor_payday", "weeks_per_period", "days_from_period_end_to_payday"];
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const DECIMAL = /^\d{1,3}(\.\d{1,2})?$/;

/** Day of the week for an ISO date, e.g. "Friday". */
export function weekdayName(iso) {
  return WEEKDAY_NAMES[weekday(iso)];
}

/** "weekly" or "every 2 weeks". */
function cadence(weeks) {
  return weeks === 1 ? "weekly" : `every ${weeks} weeks`;
}

/** Payday cycle in words, e.g. "Paid weekly on Fridays". */
export function describePayday(anchorIso, weeksPerPeriod) {
  return `Paid ${cadence(weeksPerPeriod)} on ${WEEKDAY_NAMES[weekday(anchorIso)]}s`;
}

/** Pay period in words, e.g. "Pay period Sunday–Saturday, paid 6 days after it ends". */
export function describePayPeriod(anchorIso, weeksPerPeriod, lagDays) {
  const end = addDays(anchorIso, -lagDays);
  const start = addDays(end, -(7 * weeksPerPeriod - 1));
  const days = lagDays === 1 ? "1 day" : `${lagDays} days`;
  const when = lagDays === 0 ? "paid the day it ends" : `paid ${days} after it ends`;
  return `Pay period ${WEEKDAY_NAMES[weekday(start)]}–${WEEKDAY_NAMES[weekday(end)]}, ${when}`;
}

/** One-line pay summary, e.g. "$23.50/hr · 40 hrs/week" or "$60,000.00/yr". */
export function describePay(earner) {
  if (earner.pay_type === "salary") return `${formatMoney(earner.annual_salary)}/yr`;
  return `${formatMoney(earner.hourly_rate)}/hr · ${Number(earner.default_weekly_hours)} hrs/week usually`;
}

/**
 * Withholding percent implied by one paystub, rounded half-up to 2 decimals, e.g. ("1000", "815.50") -> "18.45".
 * Uses whole cents and BigInt so the division is exact. Returns null unless 0 < net < gross, so it never
 * suggests 100%, which the form (like the API) rejects.
 */
export function withholdingFromPaystub(gross, net) {
  const [grossText, netText] = [normalizeMoneyInput(gross), normalizeMoneyInput(net)];
  if (!MONEY.test(grossText) || !MONEY.test(netText)) return null;
  const g = BigInt(toCents(grossText));
  const n = BigInt(toCents(netText));
  if (n <= 0n || n >= g) return null;
  const basisPoints = (2n * (g - n) * 10000n + g) / (2n * g);
  return `${basisPoints / 100n}.${String(basisPoints % 100n).padStart(2, "0")}`;
}

/** Empty form for a new person. */
export function emptyEarnerForm() {
  return {
    name: "",
    pay_type: "hourly",
    hourly_rate: "",
    annual_salary: "",
    withholding_percent: "",
    default_weekly_hours: "40",
    overtime_threshold_hours: "40",
    overtime_multiplier: "1.5",
    anchor_payday: "",
    weeks_per_period: "1",
    days_from_period_end_to_payday: "6",
  };
}

/** Form values for editing an existing person. */
export function earnerToForm(earner) {
  const text = (value) => (value === null || value === undefined ? "" : String(Number(value)));
  return {
    name: earner.name,
    pay_type: earner.pay_type,
    hourly_rate: earner.hourly_rate ?? "",
    annual_salary: earner.annual_salary ?? "",
    withholding_percent: text(earner.withholding_percent),
    default_weekly_hours: text(earner.default_weekly_hours),
    overtime_threshold_hours: text(earner.overtime_threshold_hours),
    overtime_multiplier: text(earner.overtime_multiplier),
    anchor_payday: earner.anchor_payday,
    weeks_per_period: String(earner.weeks_per_period),
    days_from_period_end_to_payday: String(earner.days_from_period_end_to_payday),
  };
}

/** Field-by-field validation messages, mirroring the API's rules; an empty object means valid. */
export function validateEarner(form) {
  const errors = {};
  const name = form.name.trim();
  if (!name) errors.name = "Enter a name.";
  else if (name.length > 50) errors.name = "Use 50 characters or fewer.";

  if (form.pay_type === "hourly") {
    const rate = normalizeMoneyInput(form.hourly_rate);
    if (!MONEY.test(rate) || Number(rate) <= 0) {
      errors.hourly_rate = "Enter an hourly rate like 23.50.";
    }
    const hours = form.default_weekly_hours.trim();
    if (!DECIMAL.test(hours) || Number(hours) > 168) errors.default_weekly_hours = "Enter hours from 0 to 168.";
    const threshold = form.overtime_threshold_hours.trim();
    if (!DECIMAL.test(threshold) || Number(threshold) <= 0 || Number(threshold) > 168) {
      errors.overtime_threshold_hours = "Enter hours from 1 to 168.";
    }
    const multiplier = form.overtime_multiplier.trim();
    if (!DECIMAL.test(multiplier) || Number(multiplier) < 1 || Number(multiplier) > 3) {
      errors.overtime_multiplier = "Enter a multiplier from 1 to 3, like 1.5.";
    }
  } else {
    const salary = normalizeMoneyInput(form.annual_salary);
    if (!MONEY.test(salary) || Number(salary) <= 0) errors.annual_salary = "Enter a yearly salary like 60000.";
  }

  const percent = form.withholding_percent.trim();
  if (!DECIMAL.test(percent) || Number(percent) >= 100) {
    errors.withholding_percent = "Enter a percent from 0 to 99.99.";
  }

  if (!form.anchor_payday) errors.anchor_payday = "Choose one of your paydays.";
  const lag = Number(form.days_from_period_end_to_payday);
  if (!Number.isInteger(lag) || lag < 0 || lag > 31) {
    errors.days_from_period_end_to_payday = "Enter a whole number of days from 0 to 31.";
  }
  return errors;
}

/**
 * API body for a person from valid form values. The pay amount for the other pay type is kept (so switching
 * back restores it); hourly-only settings left blank on a salaried person are omitted rather than sent empty.
 */
export function earnerPayload(form) {
  const optionalMoney = (value) => (value.trim() === "" ? null : normalizeMoneyInput(value));
  const payload = {
    name: form.name.trim(),
    pay_type: form.pay_type,
    hourly_rate: optionalMoney(form.hourly_rate),
    annual_salary: optionalMoney(form.annual_salary),
    withholding_percent: form.withholding_percent.trim(),
    default_weekly_hours: form.default_weekly_hours.trim(),
    overtime_threshold_hours: form.overtime_threshold_hours.trim(),
    overtime_multiplier: form.overtime_multiplier.trim(),
    anchor_payday: form.anchor_payday,
    weeks_per_period: Number(form.weeks_per_period),
    days_from_period_end_to_payday: Number(form.days_from_period_end_to_payday),
  };
  if (form.pay_type === "salary") {
    for (const field of ["default_weekly_hours", "overtime_threshold_hours", "overtime_multiplier"]) {
      if (payload[field] === "") delete payload[field];
    }
  }
  return payload;
}

/** Only the fields that differ from the saved person; numbers are compared by value, so "40" equals "40.00". */
export function changedEarnerFields(earner, form) {
  const next = earnerPayload(form);
  const current = earnerPayload(earnerToForm(earner));
  const numeric = (value) => typeof value === "string" && value !== "" && !Number.isNaN(Number(value));
  const same = (key, a, b) => (key !== "name" && numeric(a) && numeric(b) ? Number(a) === Number(b) : a === b);
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => !same(key, value, current[key])));
}

/** True when an edit changes someone's pay schedule (which can remove saved hours). */
export function changesPaySchedule(changes) {
  return SCHEDULE_FIELDS.some((field) => field in changes);
}
