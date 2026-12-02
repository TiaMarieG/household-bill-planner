import { useEffect, useId, useRef, useState } from "react";
import { useAlerts } from "../api/hooks.js";
import { alertPhrases, BASE_TITLE, hasAlerts, pageTitle, urgentCount } from "../lib/alerts.js";
import BillStatusList from "./calendar/BillStatusList.jsx";
import "./AlertBanner.css";

/** One labelled group of bills inside the expanded banner; renders nothing when the group is empty. */
function AlertGroup({ title, bills, today }) {
  const id = useId();
  if (bills.length === 0) return null;
  return (
    <div className="alert-group" role="group" aria-labelledby={id}>
      <p id={id} className="alert-group-title">
        {title}
      </p>
      <BillStatusList bills={bills} today={today} showDueDate />
    </div>
  );
}

/** Bar on every page for overdue bills, bills due soon, and payments not yet withdrawn; expands to fix them in place. */
export default function AlertBanner() {
  const alerts = useAlerts();
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const toggleRef = useRef(null);
  const urgent = alerts.isSuccess ? urgentCount(alerts.data) : 0;
  const resolvedWhileOpen = expanded && alerts.isSuccess && !hasAlerts(alerts.data);

  useEffect(() => {
    document.title = pageTitle(urgent);
    return () => {
      document.title = BASE_TITLE;
    };
  }, [urgent]);

  useEffect(() => {
    if (resolvedWhileOpen) toggleRef.current?.focus();
  }, [resolvedWhileOpen]);

  if (!alerts.isSuccess) return null;
  const data = alerts.data;
  const anything = hasAlerts(data);
  if (!anything && !expanded) return null;

  const tone = !anything ? "is-clear" : urgent > 0 ? "is-urgent" : "is-pending";

  return (
    <section className={`alert-banner ${tone}`} aria-label="Alerts">
      <div className="alert-banner-summary">
        <p className="alert-banner-text">
          {anything
            ? alertPhrases(data).map((phrase, index) => (
                <span key={phrase}>
                  {index > 0 && " · "}
                  <span className="alert-phrase">{phrase}</span>
                </span>
              ))
            : "All caught up: nothing needs attention."}
        </p>
        <button
          ref={toggleRef}
          type="button"
          className="button button-small"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? "Hide" : "Review"}
        </button>
      </div>
      {expanded && anything && (
        <div id={detailsId} className="alert-details">
          <AlertGroup title="Overdue" bills={data.overdue} today={data.today} />
          <AlertGroup
            title={`Due within ${data.due_soon_days} days`}
            bills={data.due_soon}
            today={data.today}
          />
          <AlertGroup title="Paid – not withdrawn yet" bills={data.pending} today={data.today} />
        </div>
      )}
    </section>
  );
}
