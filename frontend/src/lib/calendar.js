const MS_PER_DAY = 86_400_000;
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Whole-day number for a "YYYY-MM-DD" date, immune to daylight-saving shifts. */
export function dayNumber(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

/** "YYYY-MM-DD" for a whole-day number from dayNumber. */
function fromDayNumber(number) {
  return new Date(number * MS_PER_DAY).toISOString().slice(0, 10);
}

/** The date a given number of days after (or before, if negative) an ISO date. */
export function addDays(iso, days) {
  return fromDayNumber(dayNumber(iso) + days);
}

/** Day of the week for an ISO date: 0 = Sunday through 6 = Saturday. */
export function weekday(iso) {
  return (((dayNumber(iso) + 4) % 7) + 7) % 7;
}

/** True when the value is a valid "YYYY-MM" month key. */
export function isMonthKey(value) {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** The "YYYY-MM" month containing an ISO date. */
export function monthKeyOf(iso) {
  return iso.slice(0, 7);
}

/** Move a "YYYY-MM" month forward or back by a number of months. */
export function shiftMonth(key, delta) {
  const [year, month] = key.split("-").map(Number);
  const index = year * 12 + (month - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Human label such as "November 2026". */
export function monthLabel(key) {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

/** Weeks (Sunday to Saturday) covering a month, including spill-over days from neighbouring months. */
export function monthGrid(key) {
  const first = `${key}-01`;
  const last = addDays(`${shiftMonth(key, 1)}-01`, -1);
  const start = addDays(first, -weekday(first));
  const end = addDays(last, 6 - weekday(last));

  const weeks = [];
  for (let day = dayNumber(start); day <= dayNumber(end); day += 7) {
    weeks.push(
      Array.from({ length: 7 }, (_, offset) => {
        const iso = fromDayNumber(day + offset);
        return { iso, inMonth: monthKeyOf(iso) === key };
      })
    );
  }
  return weeks;
}

/** First and last ISO dates shown in a month's grid. */
export function gridRange(key) {
  const weeks = monthGrid(key);
  return { start: weeks[0][0].iso, end: weeks.at(-1)[6].iso };
}

/** Every payday on a cycle (anchor payday, repeating every N weeks) within start..end inclusive. */
export function paydaysBetween(anchorIso, weeksPerPeriod, startIso, endIso) {
  const period = 7 * weeksPerPeriod;
  const start = dayNumber(startIso);
  const offset = (((dayNumber(anchorIso) - start) % period) + period) % period;
  const paydays = [];
  for (let day = start + offset; day <= dayNumber(endIso); day += period) {
    paydays.push(fromDayNumber(day));
  }
  return paydays;
}

/** Display state for a bill on a given day: cleared, processing, scheduled (autopay not due yet), due, or overdue. */
export function billState(status, dueIso, todayIso, autopay = false) {
  if (status === "paid_cleared") return "cleared";
  if (status === "paid_pending") return "pending";
  if (dueIso < todayIso) return "overdue";
  return autopay && dueIso > todayIso ? "scheduled" : "due";
}

/** Identifies one due date of one bill, wherever it was moved to. */
export function occurrenceKey(occurrence) {
  return `${occurrence.bill_id}-${occurrence.scheduled_date}`;
}

/** Whether a due date is still waiting for someone to pay it by hand. */
export function needsPaying(occurrence) {
  return occurrence.status === "unpaid" && !occurrence.autopay;
}

/** billState for an occurrence from the API. */
export function occurrenceState(bill, todayIso) {
  return billState(bill.status, bill.due_date, todayIso, bill.autopay);
}

const STATUS_CYCLE = ["unpaid", "paid_pending", "paid_cleared"];

export const STATUS_LABELS = { unpaid: "Unpaid", paid_pending: "Processing", paid_cleared: "Paid – cleared" };

/** The status after this one in Unpaid → Processing → Paid – cleared → Unpaid, or before it when going back. */
export function nextStatus(status, backwards = false) {
  const index = STATUS_CYCLE.indexOf(status);
  const step = backwards ? -1 : 1;
  return STATUS_CYCLE[(index + step + STATUS_CYCLE.length) % STATUS_CYCLE.length];
}

/** True for a click meant to change a bill's status: Alt, Ctrl or Cmd held (Option, or ⌘, on a Mac). */
export function isStatusClick(event) {
  return event.altKey || event.ctrlKey || event.metaKey;
}

export const STATE_LABELS = {
  cleared: "Paid – cleared",
  pending: "Processing",
  scheduled: "Scheduled",
  due: "Due",
  overdue: "Overdue",
};

const STATE_ORDER = { overdue: 0, due: 1, scheduled: 2, pending: 3, cleared: 4 };

/** One day's bills, most urgent first (overdue, due, scheduled, processing, paid), then by name. */
export function sortByUrgency(bills, todayIso) {
  return [...bills].sort(
    (a, b) =>
      STATE_ORDER[occurrenceState(a, todayIso)] - STATE_ORDER[occurrenceState(b, todayIso)] ||
      a.name.localeCompare(b.name)
  );
}
