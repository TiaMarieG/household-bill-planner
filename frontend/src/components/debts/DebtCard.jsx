import { useId } from "react";
import { MONTHS, debtWarnings, formatMonthYear, kindLabel } from "../../lib/debts.js";
import { formatDate, formatMoney } from "../../lib/format.js";

/** "−$150.00 paid since" and "+ ≈$60.00 interest" notes under the balance, when there are any. */
function balanceNote(debt) {
  const parts = [`Statement ${formatMoney(debt.statement_balance)} on ${formatDate(debt.statement_date)}`];
  if (Number(debt.payments_since_statement) > 0) parts.push(`−${formatMoney(debt.payments_since_statement)} paid since`);
  if (Number(debt.estimated_interest) > 0) parts.push(`+ ≈${formatMoney(debt.estimated_interest)} interest`);
  if (debt.kind === "credit_card") parts.push("new purchases not included");
  return parts.join(" · ");
}

/**
 * One debt in payoff order: its place and why, today's balance and how it was worked out, the payment,
 * when the chosen plan pays it off, card or loan details, warnings, and the actions for it.
 */
export default function DebtCard({ debt, rank, reason, planPayoff, onUpdateBalance, onLogPayment, onEdit, onPaidOff, onDelete }) {
  const titleId = useId();
  const warnings = debtWarnings(debt);
  const progress = debt.paid_off_percent === null ? null : Math.min(Number(debt.paid_off_percent), 100);

  return (
    <li className="debt-card" aria-labelledby={titleId}>
      <div className="debt-card-top">
        <span className="debt-rank" aria-label={`Number ${rank} in payoff order`}>
          {rank}
        </span>
        <div className="debt-card-title">
          <h3 id={titleId}>{debt.name}</h3>
          <span className="tag">{kindLabel(debt.kind)}</span>
        </div>
        <p className="debt-balance">
          {debt.balance_is_estimate && <span aria-label="about">≈</span>}
          {formatMoney(debt.current_balance)}
        </p>
      </div>
      <p className="muted small debt-balance-note">{balanceNote(debt)}</p>
      <p className="debt-reason">{reason}</p>

      <dl className="debt-facts">
        <div>
          <dt>APR</dt>
          <dd>{Number(debt.apr)}%</dd>
        </div>
        <div>
          <dt>Payment</dt>
          <dd>{debt.monthly_payment === null ? "None linked" : `${formatMoney(debt.monthly_payment)}/mo`}</dd>
        </div>
        <div>
          <dt>Interest, next 12 months</dt>
          <dd>{formatMoney(debt.interest_next_12_months)}</dd>
        </div>
        <div>
          <dt>Paid off with this plan</dt>
          <dd>{planPayoff ? formatMonthYear(planPayoff) : "Not at these payments"}</dd>
        </div>
        {debt.annual_fee && (
          <div>
            <dt>Annual fee</dt>
            <dd>
              {formatMoney(debt.annual_fee)} in {MONTHS[debt.annual_fee_month - 1]}
            </dd>
          </div>
        )}
        {debt.utilization_percent !== null && (
          <div>
            <dt>Limit in use</dt>
            <dd>
              {debt.utilization_percent}% of {formatMoney(debt.credit_limit)}
            </dd>
          </div>
        )}
      </dl>
      {debt.bill_name && <p className="muted small">Paid by the “{debt.bill_name}” bill.</p>}

      {progress !== null && (
        <div className="debt-progress">
          <div
            className="debt-progress-bar"
            role="progressbar"
            aria-label={`${debt.name} paid off`}
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: `${progress}%` }} />
          </div>
          <p className="muted small">
            {progress}% of {formatMoney(debt.original_balance)} paid off
          </p>
        </div>
      )}

      {warnings.length > 0 && (
        <ul className="debt-warnings">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      <div className="row-actions debt-actions">
        <button type="button" className="button button-small" onClick={onUpdateBalance} aria-label={`Update balance for ${debt.name}`}>
          Update balance
        </button>
        <button type="button" className="button button-small" onClick={onLogPayment} aria-label={`Log a payment for ${debt.name}`}>
          Log payment
        </button>
        <button type="button" className="button button-small" onClick={onEdit} aria-label={`Edit ${debt.name}`}>
          Edit
        </button>
        <button type="button" className="button button-small" onClick={onPaidOff} aria-label={`Mark ${debt.name} paid off`}>
          Paid off
        </button>
        <button
          type="button"
          className="button button-small button-danger-text"
          onClick={onDelete}
          aria-label={`Delete ${debt.name}`}
        >
          Delete
        </button>
      </div>
    </li>
  );
}
