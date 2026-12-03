import { useConfirmBalance } from "../../api/hooks.js";
import { formatDate, formatMoney } from "../../lib/format.js";
import { relativeDay } from "../../lib/week.js";
import UpdateBalanceButton from "../week/UpdateBalanceButton.jsx";

const NAMED = 3;

/** "Rent ($1,450.00)", "Rent ($1,450.00) and Water ($40.00)", or the first three and "2 more". */
function listPaid(items) {
  const named = items.slice(0, NAMED).map((item) => `${item.name} (${formatMoney(item.amount)})`);
  const rest = items.length - named.length;
  if (rest > 0) return `${named.join(", ")} and ${rest} more`;
  return named.length < 2 ? named.join("") : `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`;
}

/**
 * The bank balance everything is worked out from, exactly as entered, with a way to update it. Paid bills never
 * come off it; when some were marked paid after it was entered, it lists them and asks whether the balance already
 * includes them. stale flags a balance from before this week started; tooOld one so old that the weeks ahead can't
 * be worked out at all.
 */
export default function BankBalance({ data, stale = false, tooOld = false, today, earners }) {
  const { balance, paid_since_balance: paidSince = [] } = data;
  const confirm = useConfirmBalance();

  return (
    <div className="bank-balance">
      <div className="bank-balance-row">
        <p className="bank-balance-amount">
          <span className="muted">Bank balance</span>{" "}
          <strong className={Number(balance.amount) < 0 ? "is-negative" : undefined}>{formatMoney(balance.amount)}</strong>
        </p>
        <UpdateBalanceButton hasBalance small primary={stale || tooOld} today={today} earners={earners} />
      </div>
      <p className="muted small">As of {relativeDay(balance.as_of_date, today).replace(/^on /, "")}.</p>
      {paidSince.length > 0 && !tooOld && (
        <div className="paid-since">
          <p>
            Marked paid since you entered this balance: {listPaid(paidSince)}. If your bank balance doesn't include{" "}
            {paidSince.length === 1 ? "it" : "them"} yet, update it.
          </p>
          <button
            type="button"
            className="button button-small"
            disabled={confirm.isPending}
            onClick={() => confirm.mutate(balance.id)}
          >
            {paidSince.length === 1 ? "It's included" : "They're included"}
          </button>
          {confirm.isError && (
            <p className="form-error" role="alert">
              Couldn't save: {confirm.error.message}
            </p>
          )}
        </div>
      )}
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
