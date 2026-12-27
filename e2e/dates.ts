import { TIME_ZONE } from "./environment";

/** Today as "YYYY-MM-DD" in the time zone the app and browser use. */
export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());
}

/** The first of the month, a number of months from now. */
export function firstOfMonth(monthsFromNow: number): string {
  const [year, month] = today().split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 + monthsFromNow, 1)).toISOString().slice(0, 10);
}
