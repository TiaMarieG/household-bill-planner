import "./AutopayMark.css";

/** Circular-arrows symbol for a bill the bank pays automatically; announced as "Autopay" unless decorative. */
export default function AutopayMark({ decorative = false }) {
  return (
    <span className="autopay-mark" title="Autopay">
      <svg viewBox="0 0 16 16" stroke="currentColor" aria-hidden="true" focusable="false">
        <g fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M13.25 8A5.25 5.25 0 0 1 4.1 11.5M2.75 8a5.25 5.25 0 0 1 9.15-3.5" />
          <path d="M12.25 1.75V4.6H9.4M3.75 14.25V11.4H6.6" />
        </g>
      </svg>
      {!decorative && <span className="visually-hidden">Autopay</span>}
    </span>
  );
}
