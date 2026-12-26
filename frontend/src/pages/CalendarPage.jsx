import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useEarners, useOccurrences, useOverdue, useSetBillStatus, useSummary } from "../api/hooks.js";
import BillsPanel from "../components/bills/BillsPanel.jsx";
import CalendarPaychecks from "../components/calendar/CalendarPaychecks.jsx";
import CalendarToPay from "../components/calendar/CalendarToPay.jsx";
import CalendarWeeksAhead from "../components/calendar/CalendarWeeksAhead.jsx";
import DayCell from "../components/calendar/DayCell.jsx";
import DayPanel from "../components/calendar/DayPanel.jsx";
import {
  WEEKDAYS,
  gridRange,
  isMonthKey,
  monthGrid,
  monthKeyOf,
  monthLabel,
  STATUS_LABELS,
  nextStatus,
  occurrenceKey,
  paydaysBetween,
  shiftMonth,
  sortByUrgency,
} from "../lib/calendar.js";
import { formatDate, formatMoney, toISODate } from "../lib/format.js";
import { sumMoney } from "../lib/money.js";
import { readPreference, savePreference } from "../lib/storage.js";
import { WEEKS_AHEAD_CHOICES, WEEKS_AHEAD_DEFAULT, windowOverlaps, windowsToFetch } from "../lib/week.js";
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

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const PANELS = [
  { id: "weeks", label: "Weeks ahead", storageKey: "calendar.weeksAhead", shownByDefault: true },
  { id: "topay", label: "To pay", storageKey: "calendar.toPay", shownByDefault: false },
  { id: "paychecks", label: "Paychecks", storageKey: "calendar.paychecks", shownByDefault: false },
  { id: "bills", label: "Bills", storageKey: "calendar.bills", shownByDefault: false },
];
const WEEKS_SHOWN_KEY = "calendar.weeksAheadRange";

/** Which side panels this browser last left open, plus one the address asks to open (?open=bills). */
function readPanelPreferences(openParam) {
  const shown = {};
  for (const panel of PANELS) {
    const stored = readPreference(panel.storageKey, panel.shownByDefault ? "shown" : "hidden");
    shown[panel.id] = panel.id === openParam || stored === "shown";
  }
  return shown;
}

/** Remember a side panel's open or closed state for this browser. */
function savePanelPreference(panel, shown) {
  savePreference(panel.storageKey, shown ? "shown" : "hidden");
}

/** How tall a week row must be to show its busiest day: the lowest bill bar, the cell's bottom padding and borders. */
function rowNeed(row) {
  let need = 0;
  for (const cell of row.cells) {
    const day = cell.firstElementChild;
    if (!day?.lastElementChild) continue;
    const dayBox = day.getBoundingClientRect();
    const borders = row.getBoundingClientRect().height - dayBox.height;
    const bottom = day.lastElementChild.getBoundingClientRect().bottom - dayBox.top;
    need = Math.max(need, bottom + (parseFloat(getComputedStyle(day).paddingBottom) || 0) + borders);
  }
  return need;
}

/**
 * Pixel height for the quieter week rows so the month reaches the bottom of the window. Rows whose bills need more
 * take what they need, and the rest share what's left. CSS uses it only on wide screens and never below its own
 * minimum, so a month too full to fit still scrolls.
 */
function useWeekHeight(tableRef, weekCount) {
  const [height, setHeight] = useState(null);

  useLayoutEffect(() => {
    const table = tableRef.current;
    if (!table || weekCount === 0) return undefined;
    const main = table.closest("main");
    const measure = () => {
      const rows = [...table.tBodies[0].rows];
      const top = table.tBodies[0].getBoundingClientRect().top + window.scrollY;
      const below = table.nextElementSibling;
      const belowSpace = below ? below.getBoundingClientRect().bottom - table.getBoundingClientRect().bottom : 0;
      const padding = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
      const available = window.innerHeight - top - belowSpace - padding;
      const needs = rows.map(rowNeed);
      let share = available / rows.length;
      for (let pass = 0; pass < rows.length; pass += 1) {
        const crowded = needs.filter((need) => need > share);
        if (crowded.length === rows.length) break;
        const next = (available - crowded.reduce((total, need) => total + need, 0)) / (rows.length - crowded.length);
        if (Math.abs(next - share) < 0.5) break;
        share = next;
      }
      const next = Math.floor(share);
      setHeight((current) => (current !== null && Math.abs(current - next) < 1 ? current : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(table.parentElement);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [tableRef, weekCount]);

  return height;
}

/** Month view of every bill due date, with panels beside it for a day, the weeks ahead and bank balance, paychecks and bills. */
export default function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const today = toISODate(new Date());
  const month = isMonthKey(params.get("month")) ? params.get("month") : monthKeyOf(today);
  const selected = ISO_DATE.test(params.get("day") ?? "") ? params.get("day") : null;
  const weekParam = ISO_DATE.test(params.get("week") ?? "") ? params.get("week") : null;
  const [shown, setShown] = useState(() => readPanelPreferences(params.get("open")));
  const panelIdPrefix = useId();
  const showWeeks = shown.weeks;
  const { start, end } = gridRange(month);
  const weeks = useMemo(() => monthGrid(month), [month]);
  const tableRef = useRef(null);
  const weekHeight = useWeekHeight(tableRef, weeks.length);
  const dayRefs = useRef(new Map());

  const occurrences = useOccurrences(start, end);
  const earners = useEarners();
  const [weeksShown, setWeeksShown] = useState(() =>
    Number(
      readPreference(WEEKS_SHOWN_KEY, String(WEEKS_AHEAD_DEFAULT), (stored) =>
        WEEKS_AHEAD_CHOICES.includes(Number(stored))
      )
    )
  );
  const summary = useSummary(windowsToFetch(weeksShown));
  const setStatus = useSetBillStatus();
  const [announcement, setAnnouncement] = useState("");
  const [pinned, setPinned] = useState(null);
  const weekShown = showWeeks || shown.paychecks;
  const chosenWeek = weekShown ? (summary.data?.windows.find((window) => window.start === weekParam) ?? null) : null;
  const billsByDate = useMemo(() => byDate(occurrences.data ?? [], today), [occurrences.data, today]);
  const paydays = useMemo(() => paydaysByDate(earners.data ?? [], start, end), [earners.data, start, end]);

  const monthBills = (occurrences.data ?? []).filter((bill) => monthKeyOf(bill.due_date) === month);
  const overdue = useOverdue();
  const overdueBills = overdue.data ?? [];

  const go = useCallback(
    ({ month: nextMonth = month, day = null, week = weekParam }) =>
      setParams({ month: nextMonth, ...(day && { day }), ...(week && { week }) }),
    [month, weekParam, setParams]
  );
  const goToMonth = (key) => go({ month: key });
  const showOldestOverdue = () => {
    const oldest = overdueBills[0];
    go({ month: monthKeyOf(oldest.due_date), day: oldest.due_date });
  };
  const openDay = (iso) => go({ day: iso });
  const closeDay = useCallback(() => {
    const returnTo = selected;
    go({});
    requestAnimationFrame(() => dayRefs.current.get(returnTo)?.focus());
  }, [go, selected]);

  const showWeek = (weekStart) => {
    const window = summary.data.windows.find((candidate) => candidate.start === weekStart);
    const visible = windowOverlaps(window, start, end);
    go({ month: visible ? month : monthKeyOf(window.start), day: visible ? selected : null, week: weekStart });
  };

  const chooseWeek = (weekStart) => {
    if (weekStart === weekParam) {
      go({ day: selected, week: null });
      return;
    }
    showWeek(weekStart);
  };

  const billsOn = (iso) => {
    const bills = billsByDate.get(iso) ?? [];
    if (pinned?.day !== iso) return bills;
    return [...bills].sort((a, b) => pinned.order.indexOf(occurrenceKey(a)) - pinned.order.indexOf(occurrenceKey(b)));
  };

  const cycleStatus = (bill, backwards) => {
    setPinned({ day: bill.due_date, order: billsOn(bill.due_date).map(occurrenceKey) });
    const status = nextStatus(bill.status, backwards);
    setStatus.mutate({ occurrence: bill, status });
    setAnnouncement(`${bill.name}, ${STATUS_LABELS[status]}`);
  };
  const savingOccurrence = setStatus.isPending ? setStatus.variables.occurrence : null;
  const savingKey = savingOccurrence ? occurrenceKey(savingOccurrence) : null;

  const togglePanel = (panel) => {
    setShown((current) => {
      savePanelPreference(panel, !current[panel.id]);
      return { ...current, [panel.id]: !current[panel.id] };
    });
  };

  const hasAside = Boolean(selected) || PANELS.some((panel) => shown[panel.id]);

  return (
    <section className={hasAside ? "calendar-page has-aside" : "calendar-page"}>
      <div className="calendar-main">
        <header className="calendar-toolbar">
          <h1>{monthLabel(month)}</h1>
          <div className="calendar-nav">
            {PANELS.map((panel) => (
              <button
                key={panel.id}
                type="button"
                className="panel-toggle"
                aria-pressed={shown[panel.id]}
                aria-controls={shown[panel.id] ? `${panelIdPrefix}-${panel.id}` : undefined}
                onClick={() => togglePanel(panel)}
              >
                {panel.label}
              </button>
            ))}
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

        {overdueBills.length > 0 && (
          <button type="button" className="overdue-stat" onClick={showOldestOverdue}>
            <span className="overdue-stat-label">Overdue</span>
            <span className="overdue-stat-value">
              {overdueBills.length} {overdueBills.length === 1 ? "bill" : "bills"} ·{" "}
              {formatMoney(sumMoney(overdueBills.map((bill) => bill.amount)))}
            </span>
            <span className="overdue-stat-hint">
              Oldest due {formatDate(overdueBills[0].due_date)}. Show it
            </span>
          </button>
        )}

        {occurrences.isPending && <p className="muted">Loading bills…</p>}
        {setStatus.isError && (
          <p className="form-error" role="alert">
            Couldn't change {setStatus.variables.occurrence.name}: {setStatus.error.message}
          </p>
        )}
        <p className="visually-hidden" role="status">
          {announcement}
        </p>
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

        <table
          ref={tableRef}
          role="table"
          className="month-grid"
          aria-label={`Bills for ${monthLabel(month)}`}
          style={weekHeight > 0 ? { "--week-height": `${weekHeight}px` } : undefined}
        >
          <thead role="rowgroup">
            <tr role="row">
              {WEEKDAYS.map((day) => (
                <th key={day} role="columnheader" scope="col">
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {weeks.map((week) => (
              <tr key={week[0].iso} role="row">
                {week.map((cell) => {
                  const inWeek = chosenWeek !== null && chosenWeek.start <= cell.iso && cell.iso <= chosenWeek.end;
                  const classes = [cell.iso === selected && "is-selected", inWeek && "in-week"].filter(Boolean);
                  return (
                    <td key={cell.iso} role="cell" className={classes.join(" ") || undefined}>
                      <DayCell
                        ref={(node) => dayRefs.current.set(cell.iso, node)}
                        iso={cell.iso}
                        inMonth={cell.inMonth}
                        bills={billsOn(cell.iso)}
                        paidPeople={paydays.get(cell.iso) ?? []}
                        today={today}
                        inWeek={inWeek}
                        onOpen={openDay}
                        onCycle={cycleStatus}
                        onLeave={(iso) => setPinned((current) => (current?.day === iso ? null : current))}
                        savingKey={savingKey}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small calendar-tip">
          Tip: hold Alt or Ctrl (Option or ⌘ on a Mac) and click a bill to move it to the next status: Unpaid,
          Processing, Paid – cleared. Add Shift to go back.
        </p>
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
            <div id={`${panelIdPrefix}-weeks`}>
              <CalendarWeeksAhead
                summary={summary}
                today={today}
                earners={earners.data ?? []}
                selectedStart={chosenWeek?.start ?? null}
                onSelect={chooseWeek}
                weeksShown={weeksShown}
                onWeeksShownChange={(weeks) => {
                  setWeeksShown(weeks);
                  savePreference(WEEKS_SHOWN_KEY, String(weeks));
                }}
              />
            </div>
          )}
          {shown.topay && (
            <div id={`${panelIdPrefix}-topay`}>
              <CalendarToPay today={today} />
            </div>
          )}
          {shown.paychecks && (
            <div id={`${panelIdPrefix}-paychecks`}>
              <CalendarPaychecks
                summary={summary}
                today={today}
                chosenStart={chosenWeek?.start ?? null}
                onChoose={showWeek}
              />
            </div>
          )}
          {shown.bills && (
            <div id={`${panelIdPrefix}-bills`}>
              <BillsPanel />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
