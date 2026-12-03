import { Link } from "react-router";
import { formatMoney } from "../../lib/format.js";
import { currentWindowIndex, formatRange, missingSetup } from "../../lib/week.js";
import WeekSummary from "../week/WeekSummary.jsx";

/**
 * The funds equation above the calendar for the chosen week, or this week when none is chosen.
 * Setup problems get a one-line pointer unless the weeks-ahead panel is already explaining them.
 */
export default function CalendarWeekFunds({ summary, today, chosenStart, explainedElsewhere }) {
  if (summary.isPending) return null;

  if (summary.isError) {
    const missing = missingSetup(summary.error);
    if (explainedElsewhere || missing === null) return null;
    return (
      <p className="muted calendar-funds-note">
        {missing === "settings" ? (
          <>
            Set your household payday in <Link to="/settings">Settings</Link> to see what's left this week.
          </>
        ) : (
          <>
            Enter your bank balance on the <Link to="/week">Week page</Link> to see what's left this week.
          </>
        )}
      </p>
    );
  }

  const { windows, balance, cleared_since_balance, cleared_since_count } = summary.data;
  const current = currentWindowIndex(windows, today);
  if (current === -1) {
    if (explainedElsewhere) return null;
    return (
      <p className="muted calendar-funds-note">
        Your bank balance is too old to project from. Update it on the <Link to="/week">Week page</Link>.
      </p>
    );
  }

  const chosen = windows.findIndex((window) => window.start === chosenStart);
  const index = chosen === -1 ? current : chosen;
  const window = windows[index];
  const containsToday = window.start <= today && today <= window.end;

  return (
    <WeekSummary
      window={window}
      isFirst={index === 0}
      title={containsToday ? "This week" : "Week ahead"}
      range={formatRange(window.start, window.end)}
      balanceNote={
        cleared_since_count > 0
          ? `Bank balance is the ${formatMoney(balance.amount)} you entered, minus ${formatMoney(cleared_since_balance)} marked Paid – cleared since.`
          : null
      }
    />
  );
}
