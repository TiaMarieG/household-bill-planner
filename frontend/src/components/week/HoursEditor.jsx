import { useId, useState } from "react";
import { useSetHours } from "../../api/hooks.js";
import { formatDate } from "../../lib/format.js";

const HOURS = /^\d{1,3}(\.\d{1,2})?$/;

/** Hours worked in one workweek: shows the usual hours as an estimate until real hours are saved. */
export default function HoursEditor({ earnerId, weekStart, hours, isDefault }) {
  const usual = String(Number(hours));
  const [value, setValue] = useState(isDefault ? "" : usual);
  const setHours = useSetHours();
  const id = useId();

  const trimmed = value.trim();
  const valid = HOURS.test(trimmed) && Number(trimmed) <= 168;
  const changed = isDefault ? trimmed !== "" : Number(trimmed) !== Number(hours);
  const error = trimmed !== "" && !valid ? "Enter hours from 0 to 168." : null;

  const save = (event) => {
    event.preventDefault();
    if (!valid || !changed) return;
    setHours.mutate({ earnerId, weekStart, hours: trimmed });
  };

  return (
    <form className="hours-editor" onSubmit={save} noValidate>
      <label htmlFor={id}>
        Hours, week of {formatDate(weekStart)}
        {isDefault && <span className="tag tag-estimate">Estimate</span>}
      </label>
      <div className="hours-row">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={value}
          placeholder={isDefault ? `${usual} (usual)` : undefined}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <button type="submit" className="button button-small" disabled={!valid || !changed || setHours.isPending}>
          {setHours.isPending ? "Saving…" : "Save hours"}
        </button>
        {!isDefault && (
          <button
            type="button"
            className="button button-small"
            disabled={setHours.isPending}
            onClick={() => setHours.mutate({ earnerId, weekStart, hours: null })}
          >
            Use usual hours
          </button>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
      {setHours.isError && (
        <p className="field-error" role="alert">
          Couldn't save: {setHours.error.message}
        </p>
      )}
    </form>
  );
}
