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
  it("replaces every page and loads no data while signed out", async () => {
    const { calls } = signedOut();

    renderApp("/bills");

    expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Main" })).not.toBeInTheDocument();
    expect(calls.map((call) => call.path)).toEqual(["/auth/me"]);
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

  it("offers a retry when the server can't be reached", async () => {
    mockApi({ "GET /auth/me": { status: 503, body: { detail: "Service unavailable" } } });
    renderApp();

    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server: Service unavailable");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
