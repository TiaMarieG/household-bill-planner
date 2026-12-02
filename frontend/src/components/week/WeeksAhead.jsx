import { formatMoney } from "../../lib/format.js";
import { sumMoney } from "../../lib/money.js";
import { formatRange, formatShortRange } from "../../lib/week.js";

/** Compact table of upcoming weeks; choosing a week shows its details. Short weeks are flagged. */
export default function WeeksAhead({ windows, selectedStart, onSelect }) {
  return (
    <section className="week-card" aria-labelledby="ahead-title">
      <h2 id="ahead-title">Weeks ahead</h2>
      <p className="muted small">Choose a week to see its bills and adjust its paychecks: hours worked or take-home.</p>
      <div className="weeks-ahead-scroll">
      <table className="weeks-ahead">
        <thead>
          <tr>
            <th scope="col">Week</th>
            <th scope="col" className="numeric hide-narrow">
              Starting
            </th>
            <th scope="col" className="numeric hide-narrow">
              Pay in
            </th>
            <th scope="col" className="numeric">
              Bills
            </th>
            <th scope="col" className="numeric">
              Left
            </th>
          </tr>
        </thead>
        <tbody>
          {windows.map((window) => {
            const short = window.remaining.startsWith("-");
            return (
              <tr key={window.start} className={window.start === selectedStart ? "is-selected" : undefined}>
                <th scope="row">
                  <button
                    type="button"
                    className="link-button"
                    aria-pressed={window.start === selectedStart}
                    onClick={() => onSelect(window.start)}
                    aria-label={formatRange(window.start, window.end)}
                  >
                    {formatShortRange(window.start, window.end)}
                  </button>
                </th>
                <td className="numeric hide-narrow">{formatMoney(window.starting_balance)}</td>
                <td className="numeric hide-narrow">{formatMoney(window.incoming)}</td>
                <td className="numeric">{formatMoney(sumMoney([window.unpaid, window.pending_withdrawal]))}</td>
                <td className={short ? "numeric is-short" : "numeric"}>
                  {formatMoney(window.remaining)}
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
