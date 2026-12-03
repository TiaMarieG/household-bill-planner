import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { mockSystemTheme } from "./test/setup.js";
import { mockApi, renderApp } from "./test/render.jsx";
import { THEME_STORAGE_KEY } from "./theme/ThemeProvider.jsx";

beforeEach(() => {
  mockApi({ "/health": { body: { status: "ok" } } });
});

describe("navigation", () => {
  it("shows the Calendar, Debts & Savings and Settings links and marks the current one", async () => {
    renderApp("/settings");

    const nav = await screen.findByRole("navigation", { name: "Main" });
    const links = [...nav.querySelectorAll("a")].map((link) => link.textContent);
    expect(links).toEqual(["Calendar", "Debts & Savings", "Settings"]);
    expect(nav.querySelector('[aria-current="page"]')).toHaveTextContent("Settings");
  });

  it("moves between pages", async () => {
    renderApp("/");

    await userEvent.click(await screen.findByRole("link", { name: "Settings" }));

    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
  });

  it.each([
    ["/week", "Paychecks"],
    ["/bills", "Bills"],
  ])("sends the old %s address to the calendar with its panel open", async (path, panel) => {
    renderApp(path);

    expect(await screen.findByRole("heading", { level: 2, name: panel })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: panel })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows a not-found page for unknown addresses", async () => {
    renderApp("/nope");

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });
});

describe("theme", () => {
  it("lives in Settings, not the page header", async () => {
    renderApp("/");

    const header = (await screen.findByRole("navigation", { name: "Main" })).closest("header");
    expect(header.querySelector('[role="radiogroup"]')).toBeNull();
  });

  it("follows the system preference by default", async () => {
    mockSystemTheme(true);

    renderApp("/settings");

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(await screen.findByRole("radio", { name: "System" })).toBeChecked();
  });

  it("updates when the system preference changes", () => {
    const system = mockSystemTheme(false);
    renderApp();

    act(() => system.change(true));

    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("saves an explicit choice and ignores the system after that", async () => {
    const system = mockSystemTheme(false);
    renderApp("/settings");

    await userEvent.click(await screen.findByRole("radio", { name: "Dark" }));
    act(() => system.change(false));

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });

  it("restores the saved choice on the next visit", async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    mockSystemTheme(true);

    renderApp("/settings");

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(await screen.findByRole("radio", { name: "Light" })).toBeChecked();
  });

  it("falls back to system when the saved value is invalid", async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "purple");

    renderApp("/settings");

    expect(await screen.findByRole("radio", { name: "System" })).toBeChecked();
  });
});

describe("server status", () => {
  it("says the server is having trouble when the health check fails", async () => {
    mockApi({ "/health": { status: 503, body: { detail: "down" } } });

    renderApp();

    expect(await screen.findByRole("alert")).toHaveTextContent("The server is having trouble right now.");
  });

  it("says it can't reach the server when the network request itself fails", async () => {
    mockApi({});
    const fakeApi = globalThis.fetch;
    globalThis.fetch = (url, options) =>
      String(url).endsWith("/health") ? Promise.reject(new TypeError("Failed to fetch")) : fakeApi(url, options);

    renderApp();

    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server.");
  });

  it("stays quiet when the API is healthy", async () => {
    renderApp();

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
