import { useCallback, useId, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useEarners, useOccurrences, useSummary } from "../api/hooks.js";
import CalendarWeeksAhead from "../components/calendar/CalendarWeeksAhead.jsx";
import DayCell from "../components/calendar/DayCell.jsx";
import DayPanel from "../components/calendar/DayPanel.jsx";
import {
  WEEKDAYS,
  billState,
  gridRange,
  isMonthKey,
  monthGrid,
  monthKeyOf,
  monthLabel,
  paydaysBetween,
  shiftMonth,
  sortByUrgency,
} from "../lib/calendar.js";
import { formatMoney, toISODate } from "../lib/format.js";
import { sumMoney } from "../lib/money.js";
import { WINDOWS_FETCHED, windowOverlaps } from "../lib/week.js";
import "./CalendarPage.css";

/** Group bill occurrences by due date, most urgent first within each day. */
function byDate(occurrences, today) {
  const groups = new Map();
  for (const occurrence of occurrences) {
    if (!groups.has(occurrence.due_date)) groups.set(occurrence.due_date, []);
    groups.get(occurrence.due_date).push(occurrence);
  }
  for (const [day, bills] of groups) groups.set(day, sortByUrgency(bills, today));
  return groups;
}

/** Names of people paid on each date in the range, keyed by date. */
function paydaysByDate(earners, start, end) {
  const groups = new Map();
  for (const earner of earners) {
    for (const day of paydaysBetween(earner.anchor_payday, earner.weeks_per_period, start, end)) {
      if (!groups.has(day)) groups.set(day, []);
      groups.get(day).push(earner.name);
    }
  }
  return groups;
}

const WEEKS_AHEAD_KEY = "calendar.weeksAhead";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Whether this browser last left the weeks-ahead panel open; open unless it was closed before. */
function readWeeksAheadPreference() {
  try {
    return window.localStorage.getItem(WEEKS_AHEAD_KEY) !== "hidden";
  } catch {
    return true;
  }
}

/** Remember the weeks-ahead panel choice for this browser; storage can be unavailable, which is fine. */
function saveWeeksAheadPreference(shown) {
  try {
    window.localStorage.setItem(WEEKS_AHEAD_KEY, shown ? "shown" : "hidden");
  } catch {
    return;
  }
}

/** Month view of every bill due date, with paydays, a panel for each day, and the weeks ahead beside it. */
export default function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const today = toISODate(new Date());
  const month = isMonthKey(params.get("month")) ? params.get("month") : monthKeyOf(today);
  const selected = ISO_DATE.test(params.get("day") ?? "") ? params.get("day") : null;
  const weekParam = ISO_DATE.test(params.get("week") ?? "") ? params.get("week") : null;
  const [showWeeks, setShowWeeks] = useState(readWeeksAheadPreference);
  const weeksPanelId = useId();
  const { start, end } = gridRange(month);
  const weeks = useMemo(() => monthGrid(month), [month]);
  const dayRefs = useRef(new Map());

  const occurrences = useOccurrences(start, end);
  const earners = useEarners();
  const summary = useSummary(WINDOWS_FETCHED);
  const chosenWeek = showWeeks ? (summary.data?.windows.find((window) => window.start === weekParam) ?? null) : null;
  const billsByDate = useMemo(() => byDate(occurrences.data ?? [], today), [occurrences.data, today]);
  const paydays = useMemo(() => paydaysByDate(earners.data ?? [], start, end), [earners.data, start, end]);

  const monthBills = (occurrences.data ?? []).filter((bill) => monthKeyOf(bill.due_date) === month);
  const stillToPay = monthBills.filter((bill) => bill.status === "unpaid");
  const overdueCount = (occurrences.data ?? []).filter(
    (bill) => billState(bill.status, bill.due_date, today) === "overdue"
  ).length;

  const go = useCallback(
    ({ month: nextMonth = month, day = null, week = weekParam }) =>
      setParams({ month: nextMonth, ...(day && { day }), ...(week && { week }) }),
    [month, weekParam, setParams]
  );
  const goToMonth = (key) => go({ month: key });
  const openDay = (iso) => go({ day: iso });
  const closeDay = useCallback(() => {
    const returnTo = selected;
    go({});
    requestAnimationFrame(() => dayRefs.current.get(returnTo)?.focus());
  }, [go, selected]);

  const chooseWeek = (weekStart) => {
    if (weekStart === weekParam) {
      go({ day: selected, week: null });
      return;
    }
    const window = summary.data.windows.find((candidate) => candidate.start === weekStart);
    const visible = windowOverlaps(window, start, end);
    go({ month: visible ? month : monthKeyOf(window.start), day: visible ? selected : null, week: weekStart });
  };

  const toggleWeeks = () => {
    setShowWeeks((shown) => {
      saveWeeksAheadPreference(!shown);
      return !shown;
    });
  };

  const hasAside = Boolean(selected) || showWeeks;

  return (
    <section className={hasAside ? "calendar-page has-aside" : "calendar-page"}>
      <div className="calendar-main">
        <header className="calendar-toolbar">
          <h1>{monthLabel(month)}</h1>
          <div className="calendar-nav">
            <button
              type="button"
              className="weeks-toggle"
              aria-pressed={showWeeks}
              aria-controls={showWeeks ? weeksPanelId : undefined}
              onClick={toggleWeeks}
            >
              Weeks ahead
            </button>
            <button type="button" onClick={() => goToMonth(shiftMonth(month, -1))} aria-label="Previous month">
              ‹
            </button>
            <button type="button" onClick={() => goToMonth(monthKeyOf(today))} disabled={month === monthKeyOf(today)}>
              Today
            </button>
            <button type="button" onClick={() => goToMonth(shiftMonth(month, 1))} aria-label="Next month">
              ›
            </button>
          </div>
        </header>

        {occurrences.isSuccess && (
          <dl className="month-stats">
            <div>
              <dt>Due this month</dt>
              <dd>{formatMoney(sumMoney(monthBills.map((bill) => bill.amount)))}</dd>
            </div>
            <div>
              <dt>Still unpaid</dt>
              <dd>{formatMoney(sumMoney(stillToPay.map((bill) => bill.amount)))}</dd>
            </div>
            {overdueCount > 0 && (
              <div className="stat-overdue">
                <dt>Overdue</dt>
                <dd>
                  {overdueCount} {overdueCount === 1 ? "bill" : "bills"}
                </dd>
              </div>
            )}
          </dl>
        )}

        {occurrences.isPending && <p className="muted">Loading bills…</p>}
        {occurrences.isError && (
          <div className="form-error" role="alert">
            <p>Couldn't load bills: {occurrences.error.message}</p>
            <button type="button" onClick={() => occurrences.refetch()}>
              Try again
            </button>
          </div>
        )}
        {occurrences.isSuccess && monthBills.length === 0 && (
          <p className="muted">No bills due this month.</p>
        )}

        <table className="month-grid" aria-label={`Bills for ${monthLabel(month)}`}>
          <thead>
            <tr>
              {WEEKDAYS.map((day) => (
                <th key={day} scope="col">
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0].iso}>
                {week.map((cell) => {
                  const inWeek = chosenWeek !== null && chosenWeek.start <= cell.iso && cell.iso <= chosenWeek.end;
                  const classes = [cell.iso === selected && "is-selected", inWeek && "in-week"].filter(Boolean);
                  return (
                    <td key={cell.iso} className={classes.join(" ") || undefined}>
                      <DayCell
                        ref={(node) => dayRefs.current.set(cell.iso, node)}
                        iso={cell.iso}
                        inMonth={cell.inMonth}
                        bills={billsByDate.get(cell.iso) ?? []}
                        paidPeople={paydays.get(cell.iso) ?? []}
                        today={today}
                        inWeek={inWeek}
                        onOpen={openDay}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {hasAside && (
        <div className="calendar-aside">
          {selected && (
            <DayPanel
              iso={selected}
              bills={billsByDate.get(selected) ?? []}
              paidPeople={paydays.get(selected) ?? []}
              today={today}
              onClose={closeDay}
            />
          )}
          {showWeeks && (
            <div id={weeksPanelId}>
              <CalendarWeeksAhead
                summary={summary}
                today={today}
                selectedStart={chosenWeek?.start ?? null}
                onSelect={chooseWeek}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
