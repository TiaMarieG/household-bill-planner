import { useId } from "react";
import { formatMonthYear } from "../../lib/debts.js";
import { formatDate, formatMoney } from "../../lib/format.js";

/** How the goal is doing against its target: when it gets there, or what it takes to get there in time. */
function targetLine(goal) {
  if (goal.target_amount === null) return null;
  if (Number(goal.current_balance) >= Number(goal.target_amount)) return "Target reached.";
  if (goal.target_date) {
    if (goal.on_track) return `On track: reaches it in ${formatMonthYear(goal.reaches_target_on)}, ahead of ${formatDate(goal.target_date)}.`;
    if (goal.per_payday_to_hit_date) {
      return `To reach it by ${formatDate(goal.target_date)}: ${formatMoney(goal.per_payday_to_hit_date)} every payday.`;
    }
  }
  return goal.reaches_target_on ? `Reaches it in ${formatMonthYear(goal.reaches_target_on)} at this rate.` : null;
}

/** One savings goal: today's balance and how it was worked out, the payday transfer, target progress, and actions. */
export default function GoalCard({ goal, onUpdateBalance, onEdit, onArchive, onDelete }) {
  const titleId = useId();
  const target = targetLine(goal);
  const moved = Number(goal.moved_since_statement) > 0;

  return (
    <li className="goal-card" aria-labelledby={titleId}>
      <div className="goal-card-top">
        <h3 id={titleId}>{goal.name}</h3>
        <p className="goal-balance">{formatMoney(goal.current_balance)}</p>
      </div>
      <p className="muted small goal-balance-note">
        {formatMoney(goal.statement_balance)} on {formatDate(goal.statement_date)}
        {moved && ` · +${formatMoney(goal.moved_since_statement)} moved since`}
      </p>
      <p className="goal-transfer">
        {goal.per_payday === null
          ? "No transfer each payday: its bill was deleted."
          : `${formatMoney(goal.per_payday)} every payday (about ${formatMoney(goal.per_month)} a month)${
              goal.next_transfer_on ? `, next on ${formatDate(goal.next_transfer_on)}` : ""
            }.`}
      </p>
      {goal.target_amount !== null && (
        <div className="debt-progress">
          <div
            className="debt-progress-bar"
            role="progressbar"
            aria-label={`${goal.name} toward its target`}
            aria-valuenow={Number(goal.progress_percent)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: `${goal.progress_percent}%` }} />
          </div>
          <p className="muted small">
            {goal.progress_percent}% of {formatMoney(goal.target_amount)}
          </p>
        </div>
      )}
      {target && <p className={goal.on_track === false ? "goal-target is-behind" : "goal-target"}>{target}</p>}
      {goal.bill_name && <p className="muted small">Mark the “{goal.bill_name}” bill paid on the calendar once it's moved.</p>}
      <div className="row-actions debt-actions">
        <button type="button" className="button button-small" onClick={onUpdateBalance} aria-label={`Update balance for ${goal.name}`}>
          Update balance
        </button>
        <button type="button" className="button button-small" onClick={onEdit} aria-label={`Edit ${goal.name}`}>
          Edit
        </button>
        <button type="button" className="button button-small" onClick={onArchive} aria-label={`Archive ${goal.name}`}>
          Archive
        </button>
        <button type="button" className="button button-small button-danger-text" onClick={onDelete} aria-label={`Delete ${goal.name}`}>
          Delete
        </button>
      </div>
    </li>
  );
}
