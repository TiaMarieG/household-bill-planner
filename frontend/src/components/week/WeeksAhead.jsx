import { useId } from "react";
import { formatMoney, formatWholeDollars } from "../../lib/format.js";
import { sumMoney } from "../../lib/money.js";
import { formatRange, formatShortDate, windowWord } from "../../lib/week.js";
import "./WeeksAhead.css";

/** Whole dollars, with the exact amount on hover; roundDown never overstates money left. */
function Money({ amount, roundDown = false }) {
  return <span title={formatMoney(amount)}>{formatWholeDollars(amount, { roundDown })}</span>;
}

/**
 * Upcoming payday-to-payday weeks, each read as one line: Pay arrives, Total is what's there once it
 * lands (last week's Left plus Pay), Bills (with savings transfers) go out, and Left is what remains.
 * Short weeks are flagged; choosing a week calls onSelect. action sits beside the title (the range menu),
 * and children between the title and the table.
 */
export default function WeeksAhead({ windows, selectedStart, onSelect, currentStart, hint, footnote, action, children }) {
  const titleId = useId();
  const word = windowWord(windows);

  return (
    <section className="week-card weeks-ahead-card" aria-labelledby={titleId}>
      <div className="weeks-ahead-header">
        <h2 id={titleId}>Weeks ahead</h2>
        {action}
      </div>
      {children}
      {hint && <p className="muted small weeks-ahead-hint">{hint}</p>}
      <div className="weeks-ahead-scroll">
        <table className="weeks-ahead">
          <thead>
            <tr>
              <th scope="col">{word === "week" ? "Week" : "Starts"}</th>
              <th scope="col" className="numeric">
                Pay
              </th>
              <th scope="col" className="numeric" title={`Last ${word}'s Left plus Pay`}>
                Total
              </th>
              <th scope="col" className="numeric" title="Bills and savings transfers">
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
                      title={formatRange(window.start, window.end)}
                    >
                      {formatShortDate(window.start)}
                    </button>
                    {window.start === currentStart && <span className="this-week">This {word}</span>}
                  </th>
                  <td className="numeric">
                    <Money amount={window.incoming} />
                  </td>
                  <td className="numeric">
                    <Money amount={sumMoney([window.starting_balance, window.incoming])} roundDown />
                  </td>
                  <td className="numeric">
                    <Money amount={sumMoney([window.unpaid, window.pending_withdrawal])} />
                  </td>
                  <td className={short ? "numeric is-short" : "numeric"}>
                    <Money amount={window.remaining} roundDown />
                    {short && <span className="visually-hidden"> (short)</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {footnote && <p className="muted small weeks-ahead-footnote">{footnote}</p>}
    </section>
  );
}
