import { addDays, dayNumber } from "./calendar.js";
import { weekdayName } from "./earners.js";
import { toCents } from "./money.js";

/** Whether two payday cycles land on exactly the same days. */
export function sameCycle(anchorA, weeksA, anchorB, weeksB) {
  if (weeksA !== weeksB) return false;
  const gap = dayNumber(anchorA) - dayNumber(anchorB);
  return ((gap % (7 * weeksA)) + 7 * weeksA) % (7 * weeksA) === 0;
}

/** "Every Friday", "Every other Thursday" or "Every 3 weeks on Monday". */
export function describeCycle(anchor, weeks) {
  const day = weekdayName(anchor);
  if (weeks === 1) return `Every ${day}`;
  if (weeks === 2) return `Every other ${day}`;
  return `Every ${weeks} weeks on ${day}`;
}

/** How the Weeks ahead rows are cut, e.g. "Weeks run Friday to Thursday" or "Two-week rows run Thursday to Wednesday". */
export function describeRows(anchor, weeks) {
  const span = `${weekdayName(anchor)} to ${weekdayName(addDays(anchor, -1))}`;
  if (weeks === 1) return `Weeks run ${span}`;
  return `${weeks === 2 ? "Two" : weeks === 3 ? "Three" : "Four"}-week rows run ${span}`;
}

/** Whether every active person is paid on the same days; true for one person, false for none. */
export function everyoneSharesPayday(people) {
  if (people.length === 0) return false;
  const [first] = people;
  return people.every((person) =>
    sameCycle(person.anchor_payday, person.weeks_per_period, first.anchor_payday, first.weeks_per_period)
  );
}

/** The person paid most often (the first of them on a tie), whose payday checks the balance most often. */
export function mostFrequentlyPaid(people) {
  return people.reduce((best, person) => (best === null || person.weeks_per_period < best.weeks_per_period ? person : best), null);
}

/** "200.00": a per-transfer amount scaled for paydays newWeeks apart instead of oldWeeks, rounded half up to the cent. */
export function scaledTransfer(amount, oldWeeks, newWeeks) {
  const cents = Math.round((toCents(amount) * newWeeks) / oldWeeks);
  return (cents / 100).toFixed(2);
}

/** About how much a transfer every `weeks` weeks comes to each month, as "433.33". */
export function monthlyFromTransfer(amount, weeks) {
  return (Math.round((toCents(amount) * 52) / 12 / weeks) / 100).toFixed(2);
}
