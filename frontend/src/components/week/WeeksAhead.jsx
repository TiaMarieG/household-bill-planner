import { useId } from "react";
import { formatMoney, formatWholeDollars } from "../../lib/format.js";
import { sumMoney } from "../../lib/money.js";
import { formatRange, formatShortRange } from "../../lib/week.js";
import "./WeeksAhead.css";

/**
 * Upcoming payday-to-payday weeks with what's left after bills; short weeks are flagged in red.
 * Choosing a week calls onSelect; compact drops the starting-balance column and shows whole dollars
 * (exact amounts on hover) for narrow spaces.
 */
export default function WeeksAhead({ windows, selectedStart, onSelect, currentStart, hint, compact = false }) {
  const titleId = useId();
  const money = (amount, options) =>
    compact ? <span title={formatMoney(amount)}>{formatWholeDollars(amount, options)}</span> : formatMoney(amount);

  return (
    <section className="week-card weeks-ahead-card" aria-labelledby={titleId}>
      <h2 id={titleId}>Weeks ahead</h2>
      {hint && <p className="muted small weeks-ahead-hint">{hint}</p>}
      <div className="weeks-ahead-scroll">
        <table className={compact ? "weeks-ahead is-compact" : "weeks-ahead"}>
          <thead>
            <tr>
              <th scope="col">Week</th>
              {!compact && (
                <th scope="col" className="numeric hide-narrow">
                  Starting
                </th>
              )}
              <th scope="col" className={compact ? "numeric" : "numeric hide-narrow"}>
                {compact ? "Pay" : "Pay in"}
              </th>
              <th scope="col" className="numeric" title="Bills and savings transfers">
                Out
              </th>
              <th scope="col" className="numeric">
                Left
              </th>
            </tr>
          </thead>
          <tbody>
            {windows.map((window) => {
              const short = window.remaining.startsWith("-");
              const selected = window.start === selectedStart;
              return (
                <tr key={window.start} className={selected ? "is-selected" : undefined}>
                  <th scope="row">
                    <button
                      type="button"
                      className="link-button"
                      aria-pressed={selected}
                      onClick={() => onSelect(window.start)}
                      aria-label={formatRange(window.start, window.end)}
                    >
                      {formatShortRange(window.start, window.end)}
                    </button>
                    {window.start === currentStart && <span className="this-week">This week</span>}
                  </th>
                  {!compact && <td className="numeric hide-narrow">{formatMoney(window.starting_balance)}</td>}
                  <td className={compact ? "numeric" : "numeric hide-narrow"}>{money(window.incoming)}</td>
                  <td className="numeric">{money(sumMoney([window.unpaid, window.pending_withdrawal]))}</td>
                  <td className={short ? "numeric is-short" : "numeric"}>
                    {money(window.remaining, { roundDown: true })}
                    {short && <span className="visually-hidden"> (short)</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
