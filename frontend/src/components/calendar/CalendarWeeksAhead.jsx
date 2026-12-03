import { Link } from "react-router";
import { WEEKS_AHEAD_SHOWN, currentWindowIndex, missingSetup } from "../../lib/week.js";
import WeeksAhead from "../week/WeeksAhead.jsx";

/** The weeks-ahead table beside the calendar, or what's needed before it can be shown. */
export default function CalendarWeeksAhead({ summary, today, selectedStart, onSelect }) {
  const notice = (body) => (
    <section className="week-card weeks-ahead-card" aria-label="Weeks ahead">
      <h2>Weeks ahead</h2>
      {body}
    </section>
  );

  if (summary.isPending) return notice(<p className="muted">Loading…</p>);
  if (summary.isError) {
    const missing = missingSetup(summary.error);
    if (missing === "settings") {
      return notice(
        <p className="muted">
          Set your household payday in <Link to="/settings">Settings</Link> to see what's left each week.
        </p>
      );
    }
    if (missing === "balance") {
      return notice(
        <p className="muted">
          Enter your bank balance above the calendar to see what's left each week.
        </p>
      );
    }
    return notice(
      <div className="form-error" role="alert">
        <p>Couldn't load weeks ahead: {summary.error.message}</p>
        <button type="button" className="button" onClick={() => summary.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  const { windows } = summary.data;
  const current = currentWindowIndex(windows, today);
  if (current === -1) {
    return notice(
      <p className="muted">
        Your bank balance is too old to project from. Update it above the calendar.
      </p>
    );
  }

  return (
    <WeeksAhead
      compact
      windows={windows.slice(current, current + WEEKS_AHEAD_SHOWN)}
      currentStart={windows[current].start}
      selectedStart={selectedStart}
      onSelect={onSelect}
      hint="Out is bills plus savings. Choose a week to highlight its days and see its numbers and paychecks."
    />
  );
}
