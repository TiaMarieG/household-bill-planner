import { useId } from "react";
import { useBills } from "../../api/hooks.js";
import "./PayLinks.css";

/** Every active bill's payment site in one alphabetical list; each opens in a new tab. */
export default function PayLinks() {
  const titleId = useId();
  const bills = useBills(false);
  const linked = (bills.data ?? [])
    .filter((bill) => bill.payment_url)
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section className="week-card" aria-labelledby={titleId}>
      <h2 id={titleId}>Pay links</h2>
      {bills.isPending && <p className="muted">Loading…</p>}
      {bills.isError && (
        <div className="form-error" role="alert">
          <p>Couldn't load the links: {bills.error.message}</p>
          <button type="button" className="button" onClick={() => bills.refetch()}>
            Try again
          </button>
        </div>
      )}
      {bills.isSuccess && linked.length === 0 && (
        <p className="muted">No links yet. Edit a bill and fill in its payment site to see it here.</p>
      )}
      {linked.length > 0 && (
        <ul className="pay-links">
          {linked.map((bill) => (
            <li key={bill.id}>
              <a href={bill.payment_url} target="_blank" rel="noopener noreferrer">
                {bill.name}
                <span aria-hidden="true">↗</span>
                <span className="visually-hidden"> (opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
