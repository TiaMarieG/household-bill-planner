import { Link } from "react-router";
import { formatDate, formatMoney } from "../../lib/format.js";
import { currentWindowIndex, formatRange, missingSetup } from "../../lib/week.js";
import BalanceCard from "../week/BalanceCard.jsx";
import UpdateBalanceButton from "../week/UpdateBalanceButton.jsx";
import WeekSummary from "../week/WeekSummary.jsx";

/** Why the week's "Bank balance" differs from what was entered (on the balance's own week), or why it may be out of date. */
function balanceNote(data, currentStart, showsBalance) {
  const { balance, cleared_since_balance, cleared_since_count } = data;
  const notes = [];
  if (showsBalance && cleared_since_count > 0) {
    notes.push(
      `Bank balance is the ${formatMoney(balance.amount)} you entered, minus ${formatMoney(cleared_since_balance)} marked Paid – cleared since.`
    );
  }
  if (balance.as_of_date < currentStart) {
    notes.push(`Your bank balance was entered for ${formatDate(balance.as_of_date)}, before this week started, so update it when you can.`);
  }
  return notes.length > 0 ? notes.join(" ") : null;
}

/**
 * The funds equation above the calendar for the chosen week, or this week when none is chosen, with
 * the bank balance it starts from and a way to update it. Without a balance it asks for one; a
 * missing payday gets a one-line pointer unless the weeks-ahead panel is already explaining it.
 */
export default function CalendarWeekFunds({ summary, today, chosenStart, explainedElsewhere, earners }) {
  if (summary.isPending) return null;

  if (summary.isError) {
    const missing = missingSetup(summary.error);
    if (missing === "balance") {
      return <BalanceCard balance={null} stale={false} today={today} earners={earners} />;
    }
    if (explainedElsewhere || missing === null) return null;
    return (
      <p className="muted calendar-funds-note">
        Set your household payday in <Link to="/settings">Settings</Link> to see what's left this week.
      </p>
    );
  }

  const { windows } = summary.data;
  const current = currentWindowIndex(windows, today);
  if (current === -1) {
    return (
      <BalanceCard
        balance={summary.data.balance}
        current={summary.data.current_balance}
        clearedTotal={summary.data.cleared_since_balance}
        clearedCount={summary.data.cleared_since_count}
        stale
        today={today}
        earners={earners}
      />
    );
  }

  const chosen = windows.findIndex((window) => window.start === chosenStart);
  const index = chosen === -1 ? current : chosen;
  const window = windows[index];
  const containsToday = window.start <= today && today <= window.end;
  const stale = summary.data.balance.as_of_date < windows[current].start;

  return (
    <WeekSummary
      window={window}
      isFirst={index === 0}
      title={containsToday ? "This week" : "Week ahead"}
      range={formatRange(window.start, window.end)}
      balanceNote={balanceNote(summary.data, windows[current].start, index === 0)}
      action={<UpdateBalanceButton hasBalance small primary={stale} today={today} earners={earners} />}
    />
  );
}
