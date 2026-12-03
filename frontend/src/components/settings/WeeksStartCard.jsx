import { useId, useState } from "react";
import { useSaveHouseholdSettings } from "../../api/hooks.js";
import {
  describeCycle,
  describeRows,
  everyoneSharesPayday,
  mostFrequentlyPaid,
} from "../../lib/weeks.js";
import Field from "../Field.jsx";
import SavingsSpacingChoice from "./SavingsSpacingChoice.jsx";

const ANOTHER_DAY = "another";

/** The choice the saved settings stand for: the followed person's id, or ANOTHER_DAY. */
function savedChoice(settings, people) {
  if (settings?.follows_earner_id && people.some((person) => person.id === settings.follows_earner_id)) {
    return String(settings.follows_earner_id);
  }
  if (settings) return ANOTHER_DAY;
  const recommended = mostFrequentlyPaid(people);
  return recommended ? String(recommended.id) : ANOTHER_DAY;
}

/** The sentence with its first letter lowercased, to continue another sentence. */
function continuing(sentence) {
  return sentence.charAt(0).toLowerCase() + sentence.slice(1);
}

/** "Alex and Sam" or "Alex, Sam and Blair". */
function names(people) {
  const list = people.map((person) => person.name);
  return list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

/**
 * Where budget weeks start: on a person's payday, which then follows that person's changes, or on a day of
 * your own. When everyone is paid on the same days it is a single line. When paydays differ it recommends
 * the person paid most often, since that checks the balance most often. When the change alters how far
 * apart paydays are and there are savings transfers, it asks whether to keep the monthly amounts.
 */
export default function WeeksStartCard({ settings, people, goals }) {
  const [expanded, setExpanded] = useState(false);
  const [choice, setChoice] = useState(() => savedChoice(settings, people));
  const [payday, setPayday] = useState(settings?.budget_anchor_payday ?? "");
  const [weeks, setWeeks] = useState(String(settings?.budget_weeks_per_period ?? 1));
  const [savingsAmounts, setSavingsAmounts] = useState("per_month");
  const [submitted, setSubmitted] = useState(false);
  const save = useSaveHouseholdSettings();
  const prefix = useId();
  const titleId = `${prefix}-title`;

  const followed = people.find((person) => person.id === settings?.follows_earner_id) ?? null;
  const shared = everyoneSharesPayday(people);
  const recommended = mostFrequentlyPaid(people);
  const chosenPerson = people.find((person) => String(person.id) === choice) ?? null;
  const target = chosenPerson
    ? { anchor: chosenPerson.anchor_payday, weeks: chosenPerson.weeks_per_period }
    : { anchor: payday, weeks: Number(weeks) };
  const unchanged =
    settings !== null &&
    (chosenPerson
      ? settings.follows_earner_id === chosenPerson.id
      : settings.follows_earner_id === null &&
        payday === settings.budget_anchor_payday &&
        Number(weeks) === settings.budget_weeks_per_period);
  const spacingChanges = settings !== null && goals.length > 0 && target.weeks !== settings.budget_weeks_per_period;
  const error = submitted && !chosenPerson && !payday ? "Choose a payday." : undefined;

  const change = (update) => {
    update();
    save.reset();
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (!chosenPerson && !payday) return;
    const body = chosenPerson
      ? { follows_earner_id: chosenPerson.id }
      : { budget_anchor_payday: payday, budget_weeks_per_period: Number(weeks) };
    save.mutate(
      { body, savingsAmounts: spacingChanges ? savingsAmounts : "per_transfer" },
      { onSuccess: () => setExpanded(false) }
    );
  };

  const cancel = () => {
    setChoice(savedChoice(settings, people));
    setPayday(settings?.budget_anchor_payday ?? "");
    setWeeks(String(settings?.budget_weeks_per_period ?? 1));
    setSubmitted(false);
    save.reset();
    setExpanded(false);
  };

  const intro = (
    <>
      <h2 id={titleId}>Weeks start on</h2>
      <p className="muted">
        Sets the rows in Weeks ahead, which bills count as left this pay period, and the day savings transfers go in.
      </p>
    </>
  );

  if (!settings && people.length === 0) {
    return (
      <section className="settings-card" aria-labelledby={titleId}>
        {intro}
        <p>Add a person above. The weeks start on their payday.</p>
      </section>
    );
  }

  if (!expanded && followed && shared) {
    return (
      <section className="settings-card" aria-labelledby={titleId}>
        {intro}
        <p className="weeks-summary">
          Payday, {continuing(describeCycle(followed.anchor_payday, followed.weeks_per_period))}.{" "}
          {people.length > 1 ? `Matches ${names(people)}.` : `Follows ${followed.name}.`}
        </p>
        <div className="weeks-summary-row">
          <p className="schedule-preview">{describeRows(followed.anchor_payday, followed.weeks_per_period)}.</p>
          <button type="button" className="button button-small" onClick={() => setExpanded(true)}>
            Change
          </button>
        </div>
        {save.isSuccess && (
          <p className="save-confirmation" role="status">
            Saved
          </p>
        )}
      </section>
    );
  }

  return (
    <form className="settings-card" onSubmit={handleSubmit} noValidate aria-labelledby={titleId}>
      {intro}
      <fieldset className="option-list">
        <legend className="visually-hidden">Weeks start on</legend>
        {people.map((person) => (
          <label key={person.id} className={choice === String(person.id) ? "option is-chosen" : "option"}>
            <input
              type="radio"
              name={`${prefix}-choice`}
              checked={choice === String(person.id)}
              onChange={() => change(() => setChoice(String(person.id)))}
            />
            <span>
              <span className="option-label">{person.name}'s payday</span>
              <span className="option-detail">
                {describeCycle(person.anchor_payday, person.weeks_per_period)} ·{" "}
                {continuing(describeRows(person.anchor_payday, person.weeks_per_period))}
              </span>
            </span>
          </label>
        ))}
        <label className={choice === ANOTHER_DAY ? "option is-chosen" : "option"}>
          <input
            type="radio"
            name={`${prefix}-choice`}
            checked={choice === ANOTHER_DAY}
            onChange={() => change(() => setChoice(ANOTHER_DAY))}
          />
          <span>
            <span className="option-label">Another day</span>
            <span className="option-detail">Pick a date and how often</span>
          </span>
        </label>
      </fieldset>
      {!shared && recommended && people.length > 1 && (
        <p className="schedule-preview">
          Recommended: {recommended.name}'s payday, because it checks your balance{" "}
          {recommended.weeks_per_period === 1 ? "every week" : "most often"}. Paychecks count in the right week either
          way.
        </p>
      )}

      {choice === ANOTHER_DAY && (
        <>
          <div className="field-row">
            <Field id={`${prefix}-payday`} label="One payday" error={error}>
              {(props) => (
                <input {...props} type="date" value={payday} onChange={(event) => change(() => setPayday(event.target.value))} />
              )}
            </Field>
            <Field id={`${prefix}-weeks`} label="Comes">
              {(props) => (
                <select {...props} value={weeks} onChange={(event) => change(() => setWeeks(event.target.value))}>
                  <option value="1">Every week</option>
                  <option value="2">Every 2 weeks</option>
                  {Number(weeks) > 2 && <option value={weeks}>Every {weeks} weeks</option>}
                </select>
              )}
            </Field>
          </div>
          {payday && <p className="schedule-preview">{describeRows(payday, Number(weeks))}.</p>}
        </>
      )}

      {spacingChanges && (
        <SavingsSpacingChoice
          name={`${prefix}-savings`}
          goals={goals}
          oldWeeks={settings.budget_weeks_per_period}
          newWeeks={target.weeks}
          value={savingsAmounts}
          onChange={setSavingsAmounts}
        />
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
        {expanded && (
          <button type="button" className="button" onClick={cancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="button button-primary" disabled={save.isPending || unchanged}>
          {save.isPending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
