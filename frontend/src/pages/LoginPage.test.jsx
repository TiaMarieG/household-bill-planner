import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockApi, renderApp, SIGNED_IN_USER } from "../test/render.jsx";

const SIGNED_OUT = { status: 401, body: { detail: "Sign in to continue" } };

function signedOut(routes = {}) {
  const state = { user: null };
  const calls = mockApi({
    "/health": { body: { status: "ok" } },
    "GET /auth/me": () => (state.user ? { body: state.user } : SIGNED_OUT),
    "POST /auth/login": ({ body }) => {
      if (body.password !== "correct horse battery") {
        return { status: 401, body: { detail: "Email or password is incorrect." } };
      }
      state.user = SIGNED_IN_USER;
      return { body: SIGNED_IN_USER };
    },
    ...routes,
  });
  return { calls, state };
}

async function fillIn(email, password) {
  await userEvent.type(await screen.findByLabelText("Email"), email);
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("LoginPage", () => {
  it("replaces every page and loads no household data while signed out", async () => {
    const { calls } = signedOut();

    renderApp("/bills");

    expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Main" })).not.toBeInTheDocument();
    expect(calls.map((call) => call.path).sort()).toEqual(["/auth/me", "/health"]);
  });

  it("uses the browser's saved-password hints", async () => {
    signedOut();
    renderApp();

    expect(await screen.findByLabelText("Email")).toHaveAttribute("autocomplete", "username");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
  });

  it("signs in and shows the page that was asked for", async () => {
    const { calls } = signedOut();
    renderApp("/nope");

    await fillIn("  alex@example.com ", "correct horse battery");

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(calls.find((call) => call.path === "/auth/login").body).toEqual({
      email: "alex@example.com",
      password: "correct horse battery",
    });
  });

  it("shows the server's reason and moves focus to it", async () => {
    signedOut();
    renderApp();

    await fillIn("alex@example.com", "wrong password");

    const error = await screen.findByRole("alert");
    expect(error).toHaveTextContent("Email or password is incorrect.");
    await waitFor(() => expect(error).toHaveFocus());
  });

  it("explains a lockout", async () => {
    signedOut({
      "POST /auth/login": {
        status: 429,
        body: { detail: "Too many failed sign-ins. Try again in 15 minutes." },
      },
    });
    renderApp();

    await fillIn("alex@example.com", "anything at all");

    expect(await screen.findByRole("alert")).toHaveTextContent("Try again in 15 minutes.");
  });

  it("asks for both fields before sending anything", async () => {
    const { calls } = signedOut();
    renderApp();

    await userEvent.click(await screen.findByRole("button", { name: "Sign in" }));

    expect(screen.getByText("Enter your email.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(calls.some((call) => call.path === "/auth/login")).toBe(false);
  });

  it("returns to sign-in when the session expires mid-use", async () => {
    mockApi({
      "/health": { body: { status: "ok" } },
      "GET /bills": SIGNED_OUT,
    });
    renderApp("/bills");

    expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
  });

  it("says the server ran into a problem and offers a retry", async () => {
    mockApi({ "GET /auth/me": { status: 500, body: "FUNCTION_INVOCATION_FAILED" } });
    renderApp();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The server ran into a problem (error 500). Try again in a minute."
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("says it can't reach the server when the network is down", async () => {
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"));
    renderApp();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Can't reach the server. Check your internet connection."
    );
  });
});

describe("demo site", () => {
  function demoSite(routes = {}) {
    const state = { user: null };
    const calls = mockApi({
      "/health": { body: { status: "ok", env: "demo", demo: true } },
      "GET /auth/me": () => (state.user ? { body: state.user } : SIGNED_OUT),
      "POST /auth/demo": () => {
        state.user = { id: 9, email: "demo@example.com", name: "Demo" };
        return { body: state.user };
      },
      "GET /settings": { body: { budget_anchor_payday: "2026-11-06", budget_weeks_per_period: 1 } },
      "GET /earners": { body: [] },
      ...routes,
    });
    return { calls, state };
  }

  it("offers one click into the demo instead of a password form", async () => {
    demoSite();
    renderApp();

    expect(await screen.findByRole("heading", { level: 1, name: "Try the demo" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Source code on GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/TiaMarieG/household-bill-planner"
    );
  });

  it("opens the demo, says it's sample data, and hides password changes", async () => {
    const { calls } = demoSite();
    renderApp("/settings");

    await userEvent.click(await screen.findByRole("button", { name: "Explore the demo" }));

    expect(await screen.findByText(/Demo with sample data/)).toBeInTheDocument();
    expect(calls.some((call) => call.method === "POST" && call.path === "/auth/demo")).toBe(true);
    const account = await screen.findByRole("region", { name: "Your account" });
    expect(account).toHaveTextContent("Password changes are turned off in the demo.");
    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();
  });

  it("shows why the demo couldn't open", async () => {
    demoSite({ "POST /auth/demo": { status: 503, body: { detail: "Database is waking up" } } });
    renderApp();

    await userEvent.click(await screen.findByRole("button", { name: "Explore the demo" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't open the demo: Database is waking up");
  });
});

describe("private site", () => {
  it("has no demo notice", async () => {
    mockApi({ "/health": { body: { status: "ok", env: "production", demo: false } } });
    renderApp("/nope");

    await screen.findByRole("heading", { name: "Page not found" });
    expect(screen.queryByText(/Demo with sample data/)).not.toBeInTheDocument();
  });
});
