/** Opens a bill's payment site in a new tab: "Pay" while it is still to be paid by hand, otherwise "Open site". */
export default function PayLink({ url, name, toPay = false }) {
  return (
    <a
      className={toPay ? "button button-small button-primary" : "button button-small"}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={toPay ? `Pay ${name} (opens in a new tab)` : `Open the site for ${name} (opens in a new tab)`}
    >
      {toPay ? "Pay" : "Open site"} <span aria-hidden="true">↗</span>
    </a>
  );
}
