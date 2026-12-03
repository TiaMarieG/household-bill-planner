import { useId } from "react";
import { formatMoney } from "../../lib/format.js";
import { sumMoney } from "../../lib/money.js";
import "./WeekSummary.css";

/** One week as an equation: starting balance + expected pay − bills = what's left, with notes on what's inside. */
export default function WeekSummary({ window, isFirst, title, range, balanceNote, action }) {
  const titleId = useId();
  const bills = sumMoney([window.unpaid, window.pending_withdrawal]);
  const short = window.remaining.startsWith("-");

  return (
    <section className="week-card week-summary" aria-labelledby={titleId}>
      <header className="week-summary-header">
        <h2 id={titleId}>{title}</h2>
        {range && <p className="muted small">{range}</p>}
        {action && <div className="week-summary-action">{action}</div>}
      </header>
      <dl className="equation">
        <div>
          <dt>{isFirst ? "Bank balance" : "Left from last week"}</dt>
          <dd>{formatMoney(window.starting_balance)}</dd>
        </div>
        <div>
          <dt>
            <span aria-hidden="true">+ </span>Expected pay
          </dt>
          <dd>{formatMoney(window.incoming)}</dd>
        </div>
        <div>
          <dt>
            <span aria-hidden="true">− </span>Bills
          </dt>
          <dd>{formatMoney(bills)}</dd>
        </div>
        <div className={short ? "equation-result is-short" : "equation-result"}>
          <dt>{short ? "Short by" : "Left after bills"}</dt>
          <dd>{formatMoney(window.remaining.replace(/^-/, ""))}</dd>
        </div>
      </dl>
      {balanceNote && <p className="muted small summary-balance-note">{balanceNote}</p>}
      {Number(window.pending_withdrawal) > 0 && (
        <p className="summary-note">
          Bills includes {formatMoney(window.pending_withdrawal)} still processing. It hasn't left your account
          yet, so it's already been subtracted here.
        </p>
      )}
      {Number(window.overdue) > 0 && (
        <p className="summary-note is-overdue">Bills includes {formatMoney(window.overdue)} overdue from earlier weeks.</p>
      )}
    </section>
  );
}
