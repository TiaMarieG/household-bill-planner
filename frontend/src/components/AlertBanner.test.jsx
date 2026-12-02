import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { BASE_TITLE } from "../lib/alerts.js";
import { mockApi, renderApp } from "../test/render.jsx";

const occurrence = (bill_id, name, due_date, amount, status = "unpaid") => ({
  bill_id,
  name,
  due_date,
  amount,
  status,
  amount_overridden: false,
});

const RENT = occurrence(1, "Rent", "2026-11-28", "1450.00");
const PHONE = occurrence(2, "Phone plan", "2026-12-02", "85.00");
const INTERNET = occurrence(3, "Internet", "2026-11-20", "79.99", "paid_pending");

const alerts = ({ overdue = [], due_soon = [], pending = [] } = {}) => ({
  today: "2026-11-30",
  due_soon_days: 3,
  overdue,
  due_soon,
  pending,
});

function setup(initial, routes = {}) {
  const state = { alerts: initial };
  const calls = mockApi({
    "/health": { body: { status: "ok" } },
    "GET /alerts": () => ({ body: state.alerts }),
    ...routes,
  });
  renderApp("/missing-page");
  return { calls, state };
}

const banner = () => screen.findByRole("region", { name: "Alerts" });

afterEach(() => {
  document.title = BASE_TITLE;
});

describe("AlertBanner", () => {
  it("summarizes every group with counts and totals on any page", async () => {
    setup(alerts({ overdue: [RENT], due_soon: [PHONE], pending: [INTERNET] }));

    expect(await banner()).toHaveTextContent(
      "1 bill overdue ($1,450.00) · 1 bill due within 3 days ($85.00) · 1 payment not yet withdrawn ($79.99)"
    );
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });

  it("puts the number of bills still to pay in the tab title", async () => {
    setup(alerts({ overdue: [RENT], due_soon: [PHONE], pending: [INTERNET] }));

    await banner();
    await waitFor(() => expect(document.title).toBe(`(2) ${BASE_TITLE}`));
  });

  it("shows payments waiting to clear without counting them in the title", async () => {
    setup(alerts({ pending: [INTERNET] }));

    expect(await banner()).toHaveTextContent("1 payment not yet withdrawn ($79.99)");
    expect(document.title).toBe(BASE_TITLE);
  });

  it("stays hidden when nothing needs attention", async () => {
    const { calls } = setup(alerts());

    await waitFor(() => expect(calls.some((call) => call.path === "/alerts")).toBe(true));
    expect(screen.queryByRole("region", { name: "Alerts" })).not.toBeInTheDocument();
  });

  it("stays hidden when alerts can't load, leaving the connection warning to explain", async () => {
    const { calls } = setup(alerts(), { "GET /alerts": { status: 500, body: { detail: "boom" } } });

    await waitFor(() => expect(calls.some((call) => call.path === "/alerts")).toBe(true));
    expect(screen.queryByRole("region", { name: "Alerts" })).not.toBeInTheDocument();
  });

  it("expands to list each group's bills and collapses again", async () => {
    setup(alerts({ overdue: [RENT], due_soon: [PHONE], pending: [INTERNET] }));
    const region = await banner();
    const toggle = within(region).getByRole("button", { name: "Review" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveTextContent("Hide");
    const overdue = within(region).getByRole("group", { name: "Overdue" });
    expect(within(overdue).getByText("Rent")).toBeInTheDocument();
    expect(within(overdue).getByText("Due Sat, Nov 28")).toBeInTheDocument();
    expect(within(region).getByRole("group", { name: "Due within 3 days" })).toHaveTextContent("Phone plan");
    expect(within(region).getByRole("group", { name: "Paid – not withdrawn yet" })).toHaveTextContent("Internet");

    await userEvent.click(toggle);

    expect(within(region).queryByRole("group", { name: "Overdue" })).not.toBeInTheDocument();
  });

  it("fixes a bill in place, then says all caught up and keeps focus on the banner", async () => {
    const { calls, state } = setup(alerts({ due_soon: [PHONE] }), {
      "PUT /bills/2/occurrences/2026-12-02": ({ body }) => {
        state.alerts = alerts();
        return { body: { ...PHONE, status: body.status } };
      },
    });
    const region = await banner();
    await userEvent.click(within(region).getByRole("button", { name: "Review" }));

    const status = within(region).getByRole("group", { name: "Status of Phone plan" });
    await userEvent.click(within(status).getByRole("radio", { name: "Paid – cleared" }));

    expect(calls.find((call) => call.method === "PUT").body).toEqual({
      status: "paid_cleared",
      amount_override: null,
    });
    expect(await within(region).findByText("All caught up: nothing needs attention.")).toBeInTheDocument();
    const hide = within(region).getByRole("button", { name: "Hide" });
    expect(hide).toHaveFocus();
    expect(document.title).toBe(BASE_TITLE);

    await userEvent.click(hide);

    expect(screen.queryByRole("region", { name: "Alerts" })).not.toBeInTheDocument();
  });

  it("keeps the banner's status buttons separate from the same bill shown on the page", async () => {
    mockApi({
      "/health": { body: { status: "ok" } },
      "GET /alerts": { body: alerts({ overdue: [RENT] }) },
      "GET /occurrences": { body: [RENT] },
      "/earners": { body: [] },
    });
    renderApp("/?month=2026-11&day=2026-11-28");

    const region = await banner();
    await userEvent.click(within(region).getByRole("button", { name: "Review" }));
    const panel = await screen.findByRole("dialog");

    for (const scope of [region, panel]) {
      const group = within(scope).getByRole("group", { name: "Status of Rent" });
      expect(within(group).getByRole("radio", { name: "Unpaid" })).toBeChecked();
    }
  });
});
