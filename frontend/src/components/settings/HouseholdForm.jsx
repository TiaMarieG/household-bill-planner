import { useId, useState } from "react";
import { useSaveHouseholdSettings } from "../../api/hooks.js";
import { weekdayName } from "../../lib/earners.js";
import Field from "../Field.jsx";

/** The payday cycle that splits time into payday-to-payday budget weeks. */
export default function HouseholdForm({ settings }) {
  const [payday, setPayday] = useState(settings?.budget_anchor_payday ?? "");
  const [weeks, setWeeks] = useState(String(settings?.budget_weeks_per_period ?? 1));
  const [submitted, setSubmitted] = useState(false);
  const save = useSaveHouseholdSettings();
  const prefix = useId();

  const error = submitted && !payday ? "Choose one of your paydays." : undefined;
  const unchanged =
    settings && payday === settings.budget_anchor_payday && Number(weeks) === settings.budget_weeks_per_period;

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (!payday) return;
    save.mutate({ budget_anchor_payday: payday, budget_weeks_per_period: Number(weeks) });
  };

  return (
    <form className="settings-card" onSubmit={handleSubmit} noValidate aria-labelledby={`${prefix}-title`}>
      <h2 id={`${prefix}-title`}>Budget week</h2>
      <p className="muted">
        Weekly totals run from one payday to the day before the next. Pick any payday; the app repeats from there.
        Savings transfers move to the new paydays when you save.
      </p>
      <div className="field-row">
        <Field id={`${prefix}-payday`} label="A household payday" error={error}>
          {(props) => (
            <input
              {...props}
              type="date"
              value={payday}
              onChange={(event) => {
                setPayday(event.target.value);
                save.reset();
              }}
            />
          )}
        </Field>
        <Field id={`${prefix}-weeks`} label="Paydays come">
          {(props) => (
            <select
              {...props}
              value={weeks}
              onChange={(event) => {
                setWeeks(event.target.value);
                save.reset();
              }}
            >
              <option value="1">Every week</option>
              <option value="2">Every 2 weeks</option>
              {Number(weeks) > 2 && <option value={weeks}>Every {weeks} weeks</option>}
            </select>
          )}
        </Field>
      </div>
      {payday && (
        <p className="schedule-preview">
          Budget weeks start every {Number(weeks) === 1 ? "" : `${weeks} weeks on `}
          {weekdayName(payday)}.
        </p>
      )}
      {save.isError && (
        <p className="form-error" role="alert">
          Couldn't save: {save.error.message}
        </p>
      )}
      <div className="form-actions">
        {save.isSuccess && unchanged && (
          <span className="save-confirmation" role="status">
            Saved
          </span>
        )}
        <button type="submit" className="button button-primary" disabled={save.isPending || unchanged}>
          {save.isPending ? "Saving…" : settings ? "Save" : "Save and continue"}
        </button>
      </div>
    </form>
  );
}
