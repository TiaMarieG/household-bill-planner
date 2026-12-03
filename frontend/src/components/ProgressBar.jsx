import "./ProgressBar.css";

/** A labelled bar filled to percent, with a caption under it. */
export default function ProgressBar({ percent, label, children }) {
  return (
    <div className="progress">
      <div
        className="progress-bar"
        role="progressbar"
        aria-label={label}
        aria-valuenow={Number(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <p className="muted small">{children}</p>
    </div>
  );
}
