import { useRef, useState } from "react";
import { Link } from "react-router";
import { useEarners, useSummary } from "../api/hooks.js";
import BillStatusList from "../components/calendar/BillStatusList.jsx";
import BalanceCard from "../components/week/BalanceCard.jsx";
import PaycheckList from "../components/week/PaycheckList.jsx";
import WeeksAhead from "../components/week/WeeksAhead.jsx";
import { sortByUrgency } from "../lib/calendar.js";
import { toISODate } from "../lib/format.js";
import { WEEKS_AHEAD_SHOWN, WINDOWS_FETCHED, currentWindowIndex, formatRange, missingSetup } from "../lib/week.js";
import "./WeekPage.css";


/** This week's paychecks and bills, the bank balance, and the weeks ahead; the funds equation lives on the calendar. */
export default function WeekPage() {
  const today = toISODate(new Date());
  const summary = useSummary(WINDOWS_FETCHED);
  const earners = useEarners();
  const [selectedStart, setSelectedStart] = useState(null);
  const headingRef = useRef(null);
  const earnerList = earners.data ?? [];

  const choose = (start) => {
    setSelectedStart(start);
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  if (summary.isPending) {
    return (
      <section>
        <h1>This week</h1>
        <p className="muted">Loading…</p>
      </section>
    );
  }

  if (summary.isError) {
    const missing = missingSetup(summary.error);
    return (
      <section className="week-page">
        <h1>This week</h1>
        {missing === "settings" && (
          <p className="week-card">
            Set your household payday in <Link to="/settings">Settings</Link> first. Budget weeks run from one
            payday to the next.
          </p>
        )}
        {missing === "balance" && <BalanceCard balance={null} stale={false} today={today} earners={earnerList} />}
        {missing === null && (
          <div className="form-error" role="alert">
            <p>Couldn't load this week: {summary.error.message}</p>
            <button type="button" className="button" onClick={() => summary.refetch()}>
              Try again
            </button>
          </div>
        )}
      </section>
    );
  }

  const { balance, windows, current_balance, cleared_since_balance, cleared_since_count } = summary.data;
  const currentIndex = currentWindowIndex(windows, today);

  if (currentIndex === -1) {
    return (
      <section className="week-page">
        <h1>This week</h1>
        <p className="form-warning">
          Your bank balance is too old to project to this week. Update it to see where things stand.
        </p>
        <BalanceCard balance={balance} stale today={today} earners={earnerList} />
      </section>
    );
  }

  const current = windows[currentIndex];
  const selected = windows.find((window) => window.start === selectedStart) ?? current;
  const isCurrent = selected === current;
  const containsToday = selected.start <= today && today <= selected.end;
  const upcoming = windows.slice(currentIndex, currentIndex + WEEKS_AHEAD_SHOWN);

  return (
    <section className="week-page">
      <header className="week-header">
        <div>
          <h1 ref={headingRef} tabIndex={-1}>
            {containsToday ? "This week" : "Week ahead"}
          </h1>
          <p className="muted">{formatRange(selected.start, selected.end)}</p>
        </div>
        {!isCurrent && (
          <button type="button" className="button" onClick={() => choose(null)}>
            Back to this week
          </button>
        )}
      </header>

      <div className="week-layout">
        <div className="week-main">
          <section className="week-card" aria-labelledby="pay-title">
            <h2 id="pay-title">Paychecks</h2>
            <PaycheckList paychecks={selected.paychecks} />
          </section>

          <section className="week-card" aria-labelledby="bills-title">
            <h2 id="bills-title">Bills</h2>
            {selected.bills.length === 0 ? (
              <p className="muted">No bills due this week.</p>
            ) : (
              <BillStatusList bills={sortByUrgency(selected.bills, today)} today={today} showDueDate />
            )}
          </section>
        </div>

        <aside className="week-aside">
          <BalanceCard
            balance={balance}
            current={current_balance}
            clearedTotal={cleared_since_balance}
            clearedCount={cleared_since_count}
            stale={balance.as_of_date < current.start}
            today={today}
            earners={earnerList}
          />
        </aside>
      </div>

      <WeeksAhead
        windows={upcoming}
        selectedStart={selected.start}
        currentStart={current.start}
        onSelect={(start) => choose(start === current.start ? null : start)}
        hint="Choose a week to see its bills and adjust its paychecks: hours worked or take-home."
      />
    </section>
  );
}
