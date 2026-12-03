import { useId } from "react";
import { currentWindowIndex, formatRange, windowWord } from "../../lib/week.js";
import PaycheckList from "../week/PaycheckList.jsx";

/** "This week", "Next week" or "Week ahead" (or "period" for longer budget windows), judged against today's date. */
function weekLabel(window, previous, today, word) {
  const contains = (candidate) => candidate && candidate.start <= today && today <= candidate.end;
  if (contains(window)) return `This ${word}`;
  if (contains(previous)) return `Next ${word}`;
  return `${word === "week" ? "Week" : "Period"} ahead`;
}

/**
 * Paychecks for one week, with hours and take-home to adjust. Shows the chosen week, or else the next week
 * with a paycheck still to come (this week's have usually landed already); its own Earlier / Later buttons
 * choose the week for the whole calendar through onChoose.
 */
export default function CalendarPaychecks({ summary, today, chosenStart, onChoose }) {
  const titleId = useId();
  const card = (body, nav) => (
    <section className="week-card paychecks-panel" aria-labelledby={titleId}>
      <h2 id={titleId}>Paychecks</h2>
      {nav}
      {body}
    </section>
  );

  if (summary.isPending) return card(<p className="muted">Loading…</p>);
  if (summary.isError) {
    return card(<p className="muted">Paychecks show here once your payday and bank balance are set up.</p>);
  }

  const { windows } = summary.data;
  const current = currentWindowIndex(windows, today);
  const word = windowWord(windows);
  if (current === -1) {
    return card(<p className="muted">Update your bank balance to see this {word}'s paychecks.</p>);
  }

  const upcoming = windows.slice(current);
  const chosen = upcoming.findIndex((window) => window.start === chosenStart);
  const nextToCome = upcoming.findIndex((window) => window.paychecks.some((paycheck) => !paycheck.deposited));
  const index = chosen !== -1 ? chosen : Math.max(nextToCome, 0);
  const window = upcoming[index];
  const allLanded = window.paychecks.length > 0 && window.paychecks.every((paycheck) => paycheck.deposited);

  const nav = (
    <div className="paychecks-nav">
      <button
        type="button"
        className="button button-small"
        aria-label={`Earlier ${word}`}
        disabled={index === 0}
        onClick={() => onChoose(upcoming[index - 1].start)}
      >
        ‹
      </button>
      <p className="paychecks-week">
        <strong>{weekLabel(window, upcoming[index - 1], today, word)}</strong>
        <span className="muted small">{formatRange(window.start, window.end)}</span>
      </p>
      <button
        type="button"
        className="button button-small"
        aria-label={`Later ${word}`}
        disabled={index === upcoming.length - 1}
        onClick={() => onChoose(upcoming[index + 1].start)}
      >
        ›
      </button>
    </div>
  );

  return card(
    <>
      <PaycheckList paychecks={window.paychecks} />
      {allLanded && index < upcoming.length - 1 && (
        <p className="muted small paychecks-hint">
          These are already in your bank balance. Use › to set hours or take-home for a later paycheck.
        </p>
      )}
    </>,
    nav
  );
}
