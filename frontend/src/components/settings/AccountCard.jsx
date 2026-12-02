import { useId, useState } from "react";
import { useChangePassword, useHealth, useLogout, useMe } from "../../api/hooks.js";
import Field from "../Field.jsx";

const MIN_PASSWORD_LENGTH = 12;

/** Field-by-field problems with a password change before it is sent; empty means ready to send. */
export function validatePasswordChange({ current, next, confirm }) {
  const errors = {};
  if (!current) errors.current = "Enter your current password.";
  if (next.length < MIN_PASSWORD_LENGTH) errors.next = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  else if (next === current) errors.next = "Choose a password different from the current one.";
  if (confirm !== next) errors.confirm = "This doesn't match the new password.";
  return errors;
}

/** Who is signed in, a sign-out button, and a form to change your own password. */
export default function AccountCard() {
  const me = useMe();
  const health = useHealth();
  const logout = useLogout();
  const change = useChangePassword();
  const [values, setValues] = useState({ current: "", next: "", confirm: "" });
  const [submitted, setSubmitted] = useState(false);
  const prefix = useId();

  if (!me.data) return null;
  const errors = submitted ? validatePasswordChange(values) : {};
  const update = (field) => (event) => {
    setValues((previous) => ({ ...previous, [field]: event.target.value }));
    change.reset();
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(validatePasswordChange(values)).length > 0) return;
    change.mutate(
      { current_password: values.current, new_password: values.next },
      {
        onSuccess: () => {
          setValues({ current: "", next: "", confirm: "" });
          setSubmitted(false);
        },
      }
    );
  };

  return (
    <section className="settings-card" aria-labelledby={`${prefix}-title`}>
      <header className="page-header">
        <h2 id={`${prefix}-title`}>Your account</h2>
        <button type="button" className="button" onClick={() => logout.mutate()} disabled={logout.isPending}>
          {logout.isPending ? "Signing out…" : "Sign out"}
        </button>
      </header>
      <p className="muted">
        Signed in as {me.data.name} ({me.data.email}).
      </p>
      {logout.isError && (
        <p className="form-error" role="alert">
          Couldn't sign out: {logout.error.message}
        </p>
      )}

      {health.data?.demo ? (
        <p className="muted">Password changes are turned off in the demo.</p>
      ) : (
        <form onSubmit={handleSubmit} noValidate aria-labelledby={`${prefix}-password-title`}>
          <h3 id={`${prefix}-password-title`} className="account-subtitle">
            Change password
          </h3>
          <input type="email" autoComplete="username" value={me.data.email} readOnly hidden />
          <Field id={`${prefix}-current`} label="Current password" error={errors.current}>
            {(props) => (
              <input
                  {...props}
                  type="password"
                  autoComplete="current-password"
                  value={values.current}
                  onChange={update("current")}
                />
            )}
          </Field>
          <div className="field-row">
            <Field
              id={`${prefix}-next`}
              label="New password"
              hint={`At least ${MIN_PASSWORD_LENGTH} characters. A few unrelated words are easy to remember.`}
              error={errors.next}
            >
              {(props) => (
                <input
                  {...props}
                  type="password"
                  autoComplete="new-password"
                  value={values.next}
                  onChange={update("next")}
                />
              )}
            </Field>
            <Field id={`${prefix}-confirm`} label="New password again" error={errors.confirm}>
              {(props) => (
                <input
                  {...props}
                  type="password"
                  autoComplete="new-password"
                  value={values.confirm}
                  onChange={update("confirm")}
                />
              )}
            </Field>
          </div>
          {change.isError && (
            <p className="form-error" role="alert">
              {change.error.message}
            </p>
          )}
          <div className="form-actions">
            {change.isSuccess && (
              <span className="save-confirmation" role="status">
                Password changed. Other browsers were signed out.
              </span>
            )}
            <button type="submit" className="button button-primary" disabled={change.isPending}>
              {change.isPending ? "Saving…" : "Change password"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
