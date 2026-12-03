import { Link } from "react-router";
import { formatMoney } from "../../lib/format.js";
import { WEEKS_AHEAD_SHOWN, currentWindowIndex, missingSetup, windowWord } from "../../lib/week.js";
import UpdateBalanceButton from "../week/UpdateBalanceButton.jsx";
import WeeksAhead from "../week/WeeksAhead.jsx";
import BankBalance from "./BankBalance.jsx";

/** One plain line about money in this week's (or period's) Bills that a bank app wouldn't show the same way. */
function thisWeekNote(window, word) {
  const parts = [];
  if (Number(window.pending_withdrawal) > 0) {
    parts.push(`${formatMoney(window.pending_withdrawal)} you've paid that hasn't left your bank account yet`);
  }
  if (Number(window.overdue) > 0) parts.push(`${formatMoney(window.overdue)} overdue from earlier ${word}s`);
  return parts.length > 0 ? `This ${word}'s bills include ${parts.join(", and ")}.` : null;
}

/** The weeks-ahead table beside the calendar with the bank balance it starts from, or what's needed first. */
export default function CalendarWeeksAhead({ summary, today, selectedStart, onSelect, earners }) {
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
          Add each person's pay in <Link to="/settings">Settings</Link> to see what's left each week.
        </p>
      );
    }
    if (missing === "balance") {
      return notice(
        <>
          <p className="muted">Enter what's in your bank account now. Everything here is worked out from it.</p>
          <UpdateBalanceButton hasBalance={false} primary today={today} earners={earners} />
        </>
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
  const word = windowWord(windows);
  if (current === -1) {
    return notice(
      <BankBalance data={summary.data} tooOld today={today} earners={earners} />
    );
  }

  return (
    <WeeksAhead
      windows={windows.slice(current, current + WEEKS_AHEAD_SHOWN)}
      currentStart={windows[current].start}
      selectedStart={selectedStart}
      onSelect={onSelect}
      hint={`Total is last ${word}'s Left plus Pay. Bills include savings transfers. Choose a ${word} to highlight its days and see its paychecks.`}
      footnote={thisWeekNote(windows[current], word)}
    >
      <BankBalance
        data={summary.data}
        stale={summary.data.balance.as_of_date < windows[current].start}
        today={today}
        earners={earners}
      />
    </WeeksAhead>
  );
}
