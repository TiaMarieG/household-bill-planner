import { useEffect, useRef, useState } from "react";
import { useDemoSignIn, useHealth, useLogin } from "../api/hooks.js";
import Field from "../components/Field.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import "./LoginPage.css";

const SOURCE_URL = "https://github.com/TiaMarieG/household-bill-planner";

/** On the public demo: a one-click way in with sample data, instead of a password form. */
function DemoEntry() {
  const enter = useDemoSignIn();
  return (
    <section className="login-card" aria-labelledby="login-title">
      <p className="login-app-name">Household Bill Planner</p>
      <h1 id="login-title">Try the demo</h1>
      <p>
        A two-person household with recurring bills, paychecks, a bank balance and alerts, all fake. Change anything
        you like; the data resets every night.
      </p>
      {enter.isError && (
        <p className="form-error" role="alert">
          Couldn't open the demo: {enter.error.message}
        </p>
      )}
      <button
        type="button"
        className="button button-primary login-submit"
        onClick={() => enter.mutate()}
        disabled={enter.isPending}
      >
        {enter.isPending ? "Opening…" : "Explore the demo"}
      </button>
      <p className="login-footnote">
        <a href={SOURCE_URL}>Source code on GitHub</a>
      </p>
    </section>
  );
}

/** Email and password sign-in, or the demo entry on the demo site; shown in place of any page until signed in. */
export default function LoginPage() {
  const health = useHealth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [missing, setMissing] = useState(false);
  const login = useLogin();
  const errorRef = useRef(null);

  useEffect(() => {
    if (login.isError) errorRef.current?.focus();
  }, [login.isError, login.error]);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setMissing(true);
      return;
    }
    login.mutate({ email: email.trim(), password });
  };

  if (health.data?.demo) {
    return (
      <main className="login-page">
        <div className="login-theme">
          <ThemeToggle />
        </div>
        <DemoEntry />
      </main>
    );
  }

  return (
    <main className="login-page">
      <div className="login-theme">
        <ThemeToggle />
      </div>
      <form className="login-card" onSubmit={handleSubmit} noValidate aria-labelledby="login-title">
        <p className="login-app-name">Household Bill Planner</p>
        <h1 id="login-title">Sign in</h1>
        {login.isError && (
          <p className="form-error" role="alert" tabIndex={-1} ref={errorRef}>
            {login.error.message}
          </p>
        )}
        <Field id="login-email" label="Email" error={missing && !email.trim() ? "Enter your email." : undefined}>
          {(props) => (
            <input
              {...props}
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          )}
        </Field>
        <Field id="login-password" label="Password" error={missing && !password ? "Enter your password." : undefined}>
          {(props) => (
            <input
              {...props}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          )}
        </Field>
        <button type="submit" className="button button-primary login-submit" disabled={login.isPending}>
          {login.isPending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
