import { formatDate, formatMoney } from "../../lib/format.js";
import HoursEditor from "./HoursEditor.jsx";
import PaycheckAmountEditor from "./PaycheckAmountEditor.jsx";
import "./PaycheckList.css";

/** Each expected paycheck in a week: take-home pay, how it was worked out, and hours and amount to adjust it. */
export default function PaycheckList({ paychecks }) {
  if (paychecks.length === 0) return <p className="muted">No paydays this week.</p>;

  return (
    <ul className="paycheck-list">
      {paychecks.map((paycheck) => (
        <li
          key={`${paycheck.earner_id}-${paycheck.payday}`}
          className={paycheck.deposited ? "paycheck is-deposited" : "paycheck"}
        >
          <div className="paycheck-header">
            <h3>
              {paycheck.earner_name} <span className="muted">· {formatDate(paycheck.payday)}</span>
            </h3>
            <p className="paycheck-net">{formatMoney(paycheck.net)}</p>
          </div>
          <p className="muted small">
            {paycheck.net_overridden
              ? "Amount set by you"
              : `${formatMoney(paycheck.gross)} before withholding`}
            {!paycheck.net_overridden && paycheck.weeks.length === 0 && " · salary"}
            {!paycheck.net_overridden &&
              paycheck.uses_default_hours &&
              !paycheck.deposited &&
              " · estimate until hours are entered"}
          </p>
          {paycheck.deposited ? (
            <p className="tag">Already in your bank balance</p>
          ) : (
            <div className="paycheck-editors">
              {paycheck.weeks.map((week) => (
                <HoursEditor
                  key={`${week.week_start}-${week.hours}-${week.is_default}`}
                  earnerId={paycheck.earner_id}
                  weekStart={week.week_start}
                  hours={week.hours}
                  isDefault={week.is_default}
                />
              ))}
              <PaycheckAmountEditor
                key={`${paycheck.payday}-${paycheck.net}-${paycheck.net_overridden}`}
                earnerId={paycheck.earner_id}
                payday={paycheck.payday}
                net={paycheck.net}
                calculatedNet={paycheck.calculated_net}
                overridden={paycheck.net_overridden}
              />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
