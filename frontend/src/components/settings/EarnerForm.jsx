import { useId, useState } from "react";
import {
  changedEarnerFields,
  changesPaySchedule,
  describePayPeriod,
  describePayday,
  earnerPayload,
  earnerToForm,
  emptyEarnerForm,
  validateEarner,
  withholdingFromPaystub,
} from "../../lib/earners.js";
import Field from "../Field.jsx";
import FormActions from "../FormActions.jsx";
import MoneyInput from "../MoneyInput.jsx";
import SavingsSpacingChoice from "./SavingsSpacingChoice.jsx";

/** Gross and net from one paystub turned into a withholding percent the user can apply. */
function PaystubCalculator({ onUse }) {
  const [gross, setGross] = useState("");
  const [net, setNet] = useState("");
  const prefix = useId();
  const percent = withholdingFromPaystub(gross, net);
  const attempted = gross.trim() !== "" && net.trim() !== "";

  return (
    <details className="paystub-calculator">
      <summary>Work it out from a paystub</summary>
      <p className="field-hint">Use one recent paystub. Net divided by gross covers taxes and any deductions.</p>
      <div className="field-row">
        <Field id={`${prefix}-gross`} label="Gross pay">
          {(props) => (
            <input
              {...props}
              type="text"
              inputMode="decimal"
              value={gross}
              onChange={(event) => setGross(event.target.value)}
            />
          )}
        </Field>
        <Field id={`${prefix}-net`} label="Net (take-home) pay">
          {(props) => (
            <input
              {...props}
              type="text"
              inputMode="decimal"
              value={net}
              onChange={(event) => setNet(event.target.value)}
            />
          )}
        </Field>
      </div>
      {percent !== null && (
        <p className="paystub-result" role="status">
          {percent}% withheld{" "}
          <button type="button" className="button button-small" onClick={() => onUse(percent)}>
            Use {percent}%
          </button>
        </p>
      )}
      {percent === null && attempted && (
        <p className="field-error">Net pay must be less than gross pay, and both must be amounts like 1000.00.</p>
      )}
    </details>
  );
}

/**
 * Add or edit a person's pay settings. For a new person, onSubmit gets the full payload; for an edit, only
 * the fields that changed. Warns before saving a pay schedule change, because that can remove saved hours.
 * When the budget weeks follow this person (setsWeeks) and their paydays change spacing, it asks whether
 * savings transfers keep about the same each month; onSubmit gets that answer second.
 */
export default function EarnerForm({ earner, setsWeeks = false, savingsGoals = [], saving, serverError, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => (earner ? earnerToForm(earner) : emptyEarnerForm()));
  const [submitted, setSubmitted] = useState(false);
  const [savingsAmounts, setSavingsAmounts] = useState("per_month");
  const prefix = useId();
  const id = (name) => `${prefix}-${name}`;

  const hourly = form.pay_type === "hourly";
  const errors = submitted ? validateEarner(form) : {};
  const changes = earner ? changedEarnerFields(earner, form) : null;
  const scheduleWarning = earner && changesPaySchedule(changes);
  const spacingChanges =
    Boolean(earner) && setsWeeks && savingsGoals.length > 0 && Number(form.weeks_per_period) !== earner.weeks_per_period;
  const lag = Number(form.days_from_period_end_to_payday);
  const schedulePreview =
    form.anchor_payday && Number.isInteger(lag) && lag >= 0 && lag <= 31
      ? `${describePayday(form.anchor_payday, Number(form.weeks_per_period))}. ${describePayPeriod(
          form.anchor_payday,
          Number(form.weeks_per_period),
          lag
        )}.`
      : null;

  const set = (field, value) => setForm((previous) => ({ ...previous, [field]: value }));
  const update = (field) => (event) => set(field, event.target.value);

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(validateEarner(form)).length > 0) return;
    if (earner && Object.keys(changes).length === 0) {
      onCancel();
      return;
    }
    onSubmit(earner ? changes : earnerPayload(form), spacingChanges ? savingsAmounts : "per_transfer");
  };

  return (
    <form className="earner-form" onSubmit={handleSubmit} noValidate>
      <Field id={id("name")} label="Name" error={errors.name}>
        {(props) => (
          <input {...props} type="text" value={form.name} onChange={update("name")} autoComplete="off" data-autofocus />
        )}
      </Field>

      <fieldset className="choice-group">
        <legend>Paid by</legend>
        {[
          ["hourly", "The hour"],
          ["salary", "Salary"],
        ].map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name={id("pay-type")}
              value={value}
              checked={form.pay_type === value}
              onChange={() => set("pay_type", value)}
            />
            {label}
          </label>
        ))}
      </fieldset>

      <div className="field-row">
        {hourly ? (
          <Field id={id("rate")} label="Hourly rate" error={errors.hourly_rate}>
            {(props) => <MoneyInput {...props} value={form.hourly_rate} onChange={update("hourly_rate")} />}
          </Field>
        ) : (
          <Field id={id("salary")} label="Yearly salary" error={errors.annual_salary}>
            {(props) => <MoneyInput {...props} value={form.annual_salary} onChange={update("annual_salary")} />}
          </Field>
        )}
        <Field
          id={id("withholding")}
          label="Withheld from pay (%)"
          hint="Taxes and deductions, as a percent of gross."
          error={errors.withholding_percent}
        >
          {(props) => (
            <input
              {...props}
              type="text"
              inputMode="decimal"
              value={form.withholding_percent}
              onChange={update("withholding_percent")}
            />
          )}
        </Field>
      </div>

      <PaystubCalculator onUse={(percent) => set("withholding_percent", percent)} />

      {hourly && (
        <>
          <Field
            id={id("hours")}
            label="Usual hours per week"
            hint="Used for weeks where no hours have been entered yet."
            error={errors.default_weekly_hours}
          >
            {(props) => (
              <input
                {...props}
                type="text"
                inputMode="decimal"
                value={form.default_weekly_hours}
                onChange={update("default_weekly_hours")}
              />
            )}
          </Field>
          <details className="advanced">
            <summary>Overtime</summary>
            <div className="field-row">
              <Field
                id={id("ot-threshold")}
                label="Overtime after (hours/week)"
                error={errors.overtime_threshold_hours}
              >
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    inputMode="decimal"
                    value={form.overtime_threshold_hours}
                    onChange={update("overtime_threshold_hours")}
                  />
                )}
              </Field>
              <Field id={id("ot-multiplier")} label="Overtime rate (×)" error={errors.overtime_multiplier}>
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    inputMode="decimal"
                    value={form.overtime_multiplier}
                    onChange={update("overtime_multiplier")}
                  />
                )}
              </Field>
            </div>
          </details>
        </>
      )}

      <div className="field-row">
        <Field id={id("payday")} label="One of their paydays" error={errors.anchor_payday}>
          {(props) => <input {...props} type="date" value={form.anchor_payday} onChange={update("anchor_payday")} />}
        </Field>
        <Field id={id("cycle")} label="Paid">
          {(props) => (
            <select {...props} value={form.weeks_per_period} onChange={update("weeks_per_period")}>
              <option value="1">Every week</option>
              <option value="2">Every 2 weeks</option>
              {Number(form.weeks_per_period) > 2 && (
                <option value={form.weeks_per_period}>Every {form.weeks_per_period} weeks</option>
              )}
            </select>
          )}
        </Field>
      </div>
      <Field
        id={id("lag")}
        label="Days from end of pay period to payday"
        hint="If the pay period ends Saturday and payday is the next Friday, that's 6."
        error={errors.days_from_period_end_to_payday}
      >
        {(props) => (
          <input
            {...props}
            type="number"
            min="0"
            max="31"
            step="1"
            value={form.days_from_period_end_to_payday}
            onChange={update("days_from_period_end_to_payday")}
          />
        )}
      </Field>
      {schedulePreview && <p className="schedule-preview">{schedulePreview}</p>}

      {scheduleWarning && (
        <p className="form-warning" role="status">
          Changing this pay schedule removes saved hours for weeks that no longer line up with it.
        </p>
      )}
      {spacingChanges && (
        <SavingsSpacingChoice
          name={id("savings")}
          goals={savingsGoals}
          oldWeeks={earner.weeks_per_period}
          newWeeks={Number(form.weeks_per_period)}
          value={savingsAmounts}
          onChange={setSavingsAmounts}
        />
      )}
      <FormActions error={serverError} saving={saving} submitLabel={earner ? "Save changes" : "Add person"} onCancel={onCancel} />
    </form>
  );
}
