import { useEffect, useRef, useState } from "react";
import { useLogin } from "../api/hooks.js";
import Field from "../components/Field.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import "./LoginPage.css";

/** Email and password sign-in; shown in place of any page until someone is signed in. */
export default function LoginPage() {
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
