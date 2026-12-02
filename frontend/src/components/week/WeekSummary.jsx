import { Link } from "react-router";
import { formatMoney } from "../../lib/format.js";
import { sumMoney } from "../../lib/money.js";

/** One week as an equation: starting balance + expected pay − bills = what's left, with notes on what's inside. */
export default function WeekSummary({ window, isFirst }) {
  const bills = sumMoney([window.unpaid, window.pending_withdrawal]);
  const short = window.remaining.startsWith("-");

  return (
    <section className="week-card week-summary" aria-label="Week summary">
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
      {Number(window.pending_withdrawal) > 0 && (
        <p className="summary-note">
          Bills includes {formatMoney(window.pending_withdrawal)} paid but not withdrawn yet. It's still in your
          account, so it's already been subtracted here.
        </p>
      )}
      {Number(window.overdue) > 0 && (
        <p className="summary-note is-overdue">
          Bills includes {formatMoney(window.overdue)} overdue from earlier weeks.{" "}
          <Link to="/">See them on the calendar</Link>.
        </p>
      )}
    </section>
  );
}
