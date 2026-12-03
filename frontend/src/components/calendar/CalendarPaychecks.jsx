import { useId } from "react";
import { currentWindowIndex, formatRange } from "../../lib/week.js";
import PaycheckList from "../week/PaycheckList.jsx";

/** Paychecks for the chosen week (this week when none is chosen), with hours and take-home to adjust. */
export default function CalendarPaychecks({ summary, today, chosenStart }) {
  const titleId = useId();
  const card = (body, range) => (
    <section className="week-card paychecks-panel" aria-labelledby={titleId}>
      <h2 id={titleId}>Paychecks</h2>
      {range && <p className="muted small paychecks-range">{range}</p>}
      {body}
    </section>
  );

  if (summary.isPending) return card(<p className="muted">Loading…</p>);
  if (summary.isError) {
    return card(<p className="muted">Paychecks show here once your payday and bank balance are set up.</p>);
  }

  const { windows } = summary.data;
  const current = currentWindowIndex(windows, today);
  const window = windows.find((candidate) => candidate.start === chosenStart) ?? windows[current];
  if (!window) return card(<p className="muted">Update your bank balance to see this week's paychecks.</p>);

  return card(<PaycheckList paychecks={window.paychecks} />, formatRange(window.start, window.end));
}
