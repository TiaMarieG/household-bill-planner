import { formatDate, formatMoney } from "../../lib/format.js";
import { relativeDay } from "../../lib/week.js";
import UpdateBalanceButton from "../week/UpdateBalanceButton.jsx";

/**
 * The bank balance everything is worked out from, with a way to update it: what was entered, minus bills
 * and savings marked Paid – cleared since. stale flags a balance from before this week started; tooOld one
 * so old that the weeks ahead can't be worked out at all.
 */
export default function BankBalance({ data, stale = false, tooOld = false, today, earners }) {
  const { balance, current_balance: current, cleared_since_balance: cleared, cleared_since_count: count } = data;
  const amount = current ?? balance.amount;

  return (
    <div className="bank-balance">
      <div className="bank-balance-row">
        <p className="bank-balance-amount">
          <span className="muted">Bank balance</span>{" "}
          <strong className={Number(amount) < 0 ? "is-negative" : undefined}>{formatMoney(amount)}</strong>
        </p>
        <UpdateBalanceButton hasBalance small primary={stale || tooOld} today={today} earners={earners} />
      </div>
      <p className="muted small">
        {count > 0
          ? `${formatMoney(balance.amount)} entered ${relativeDay(balance.as_of_date, today).replace(/^on /, "")}, minus ${formatMoney(cleared)} marked Paid – cleared since.`
          : `As of ${relativeDay(balance.as_of_date, today).replace(/^on /, "")}.`}
      </p>
      {tooOld && (
        <p className="form-warning">
          Entered for {formatDate(balance.as_of_date)}, too long ago to work out this week. Update it to see the weeks
          ahead.
        </p>
      )}
      {stale && (
        <p className="form-warning">
          Entered for {formatDate(balance.as_of_date)}, before this week started, so these numbers may be off. Update it
          when you can.
        </p>
      )}
    </div>
  );
}
