import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderApp } from "../test/render.jsx";

const goal = (id, name, overrides = {}) => ({
  id,
  name,
  is_active: true,
  bill_id: 20 + id,
  bill_name: `Savings: ${name}`,
  per_payday: "100.00",
  per_month: "433.33",
  next_transfer_on: "2026-12-04",
  statement_balance: "1250.00",
  statement_date: "2026-11-30",
  moved_since_statement: "0.00",
  current_balance: "1250.00",
  target_amount: null,
  target_date: null,
  progress_percent: null,
  reaches_target_on: null,
  per_payday_to_hit_date: null,
  on_track: null,
  ...overrides,
});

const EMERGENCY = goal(1, "Emergency fund", {
  moved_since_statement: "100.00",
  current_balance: "1350.00",
  target_amount: "5000.00",
  progress_percent: "27.0",
  reaches_target_on: "2027-08-27",
});
const VACATION = goal(2, "Vacation", {
  per_payday: "50.00",
  per_month: "216.67",
  current_balance: "320.00",
  target_amount: "2000.00",
  target_date: "2027-08-01",
  progress_percent: "16.0",
  reaches_target_on: "2027-11-26",
  per_payday_to_hit_date: "48.01",
  on_track: false,
});

const overview = (goals = [EMERGENCY, VACATION], archived = []) => ({
  goals,
  archived,
  total_saved: "1670.00",
  per_payday: "150.00",
  per_month: "650.00",
});

function setup({ body = overview(), routes = {} } = {}) {
  const calls = mockApi({
    "/health": { body: { status: "ok" } },
    "GET /savings": { body },
    "POST /savings": ({ body: sent }) => ({ status: 201, body: { id: 9, bill_id: 30, ...sent } }),
    "PATCH /savings/1": { status: 204 },
    "PATCH /savings/2": { status: 204 },
    "DELETE /savings/2": { status: 204 },
    "POST /savings/1/balances": { status: 204 },
    ...routes,
  });
  renderApp("/debts?view=savings");
  return { calls, writes: () => calls.filter((call) => call.method !== "GET") };
}

const card = (name) => screen.getByRole("listitem", { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 9, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("switching between debts and savings", () => {
  it("opens savings from its address and switches back to debts", async () => {
    mockApi({
      "/health": { body: { status: "ok" } },
      "GET /savings": { body: overview() },
      "GET /debts/overview": { status: 500, body: { detail: "skip" } },
    });
    renderApp("/savings");

    expect(await screen.findByRole("heading", { level: 1, name: "Savings" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Savings" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Debts" }));
    expect(screen.getByRole("heading", { level: 1, name: "Debts" })).toBeInTheDocument();
  });
});

describe("goals", () => {
  it("shows totals and each goal's balance, transfer and progress", async () => {
    setup();

    await screen.findByText("Emergency fund");
    expect(screen.getByText("Total saved").nextElementSibling).toHaveTextContent("$1,670.00");
    expect(screen.getByText("Every payday").nextElementSibling).toHaveTextContent("$150.00");
    expect(card("Emergency fund")).toHaveTextContent("$1,250.00 on Mon, Nov 30 · +$100.00 moved since");
    expect(card("Emergency fund")).toHaveTextContent("$100.00 every payday (about $433.33 a month), next on Fri, Dec 4.");
    expect(card("Emergency fund")).toHaveTextContent("Reaches it in August 2027 at this rate.");
    expect(within(card("Emergency fund")).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "27");
  });

  it("leaves out the monthly amount when there isn't one", async () => {
    setup({ body: overview([goal(1, "Emergency fund", { per_month: null, next_transfer_on: null })]) });

    await screen.findByText("Emergency fund");
    expect(card("Emergency fund")).toHaveTextContent("$100.00 every payday.");
    expect(card("Emergency fund")).not.toHaveTextContent("about");
  });

  it("says what each payday needs to be to hit a target date", async () => {
    setup();

    await screen.findByText("Vacation");
    expect(card("Vacation")).toHaveTextContent("To reach it by Sun, Aug 1: $48.01 every payday.");
  });

  it("explains what to do with no goals", async () => {
    setup({ body: overview([]) });

    expect(await screen.findByText(/No savings goals yet/)).toBeInTheDocument();
  });
});

describe("adding and changing goals", () => {
  it("adds a goal with its amount every payday and a target", async () => {
    const { writes } = setup();
    await screen.findByText("Emergency fund");

    await userEvent.click(screen.getByRole("button", { name: "Add goal" }));
    const dialog = screen.getByRole("dialog", { name: "Add savings goal" });
    await userEvent.type(within(dialog).getByLabelText("Name"), "New car");
    await userEvent.type(within(dialog).getByLabelText("Every payday"), "75");
    await userEvent.type(within(dialog).getByLabelText("In it now"), "0");
    await userEvent.type(within(dialog).getByLabelText("Target (optional)"), "$8,000");
    fireEvent.change(within(dialog).getByLabelText("By (optional)"), { target: { value: "2028-01-01" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Add goal" }));

    expect(writes()[0]).toMatchObject({
      method: "POST",
      path: "/savings",
      body: { name: "New car", per_payday: "75", balance: "0", balance_as_of: "2026-12-03", target_amount: "8000", target_date: "2028-01-01" },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("points to Settings when there's no household payday yet", async () => {
    setup({ routes: { "POST /savings": { status: 409, body: { detail: "Add a person in Settings first, so savings know which payday to move on" } } } });
    await screen.findByText("Emergency fund");
    await userEvent.click(screen.getByRole("button", { name: "Add goal" }));
    const dialog = screen.getByRole("dialog", { name: "Add savings goal" });
    await userEvent.type(within(dialog).getByLabelText("Name"), "Fund");
    await userEvent.type(within(dialog).getByLabelText("Every payday"), "10");
    await userEvent.type(within(dialog).getByLabelText("In it now"), "0");

    await userEvent.click(within(dialog).getByRole("button", { name: "Add goal" }));

    expect(await within(dialog).findByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
  });

  it("changes the amount every payday", async () => {
    const { writes } = setup();
    await screen.findByText("Emergency fund");

    await userEvent.click(screen.getByRole("button", { name: "Edit Emergency fund" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Emergency fund" });
    await userEvent.clear(within(dialog).getByLabelText("Every payday"));
    await userEvent.type(within(dialog).getByLabelText("Every payday"), "150");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(writes()[0]).toMatchObject({ method: "PATCH", path: "/savings/1", body: { per_payday: "150", target_amount: "5000.00" } });
  });

  it("records a new balance from the account", async () => {
    const { writes } = setup();
    await screen.findByText("Emergency fund");

    await userEvent.click(screen.getByRole("button", { name: "Update balance for Emergency fund" }));
    const dialog = screen.getByRole("dialog", { name: "Update balance for Emergency fund" });
    await userEvent.type(within(dialog).getByLabelText("Balance"), "1,360.25");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save balance" }));

    expect(writes()[0]).toMatchObject({ path: "/savings/1/balances", body: { amount: "1360.25", as_of_date: "2026-12-03" } });
  });

  it("archives a goal and restores an archived one", async () => {
    const archived = goal(3, "Old fund", { is_active: false, per_payday: null });
    const { writes } = setup({ body: overview([EMERGENCY], [archived]), routes: { "PATCH /savings/3": { status: 204 } } });
    await screen.findByText("Emergency fund");

    await userEvent.click(screen.getByRole("button", { name: "Archive Emergency fund" }));
    await userEvent.click(screen.getByRole("button", { name: "Restore Old fund" }));

    expect(writes()).toEqual([
      expect.objectContaining({ path: "/savings/1", body: { is_active: false } }),
      expect.objectContaining({ path: "/savings/3", body: { is_active: true } }),
    ]);
  });

  it("deletes only after confirming, offering archiving instead", async () => {
    const { writes } = setup();
    await screen.findByText("Vacation");

    await userEvent.click(screen.getByRole("button", { name: "Delete Vacation" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Vacation?" });
    expect(dialog).toHaveTextContent("its transfer bill");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete permanently" }));

    expect(writes()[0]).toMatchObject({ method: "DELETE", path: "/savings/2" });
  });
});
