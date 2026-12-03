import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderApp } from "../../test/render.jsx";

const EARNERS = [
  { id: 1, name: "Alex", is_active: true, anchor_payday: "2026-11-06", weeks_per_period: 1 },
  { id: 2, name: "Sam", is_active: true, anchor_payday: "2026-11-06", weeks_per_period: 2 },
];

const paycheck = (earner_id, earner_name, payday, net, overrides = {}) => ({
  earner_id,
  earner_name,
  payday,
  weeks: [{ week_start: "2026-11-15", hours: "40.00", is_default: true }],
  gross: "940.00",
  net,
  calculated_net: net,
  net_overridden: false,
  uses_default_hours: true,
  deposited: false,
  ...overrides,
});

const occurrence = (bill_id, name, due_date, amount, status = "unpaid") => ({
  bill_id,
  name,
  due_date,
  amount,
  status,
  amount_overridden: false,
});

function summary({ asOf = "2026-11-26", amount = "1840.27" } = {}) {
  return {
    balance: { id: 1, amount, as_of_date: asOf, includes_same_day_pay: null, recorded_at: "2026-11-26T18:00:00Z" },
    windows: [
      {
        start: "2026-11-20",
        end: "2026-11-26",
        starting_balance: amount,
        incoming: "0.00",
        unpaid: "65.00",
        pending_withdrawal: "25.00",
        overdue: "0.00",
        remaining: "1750.27",
        paychecks: [paycheck(1, "Alex", "2026-11-20", "772.68", { deposited: true })],
        bills: [
          occurrence(3, "Water & sewer", "2026-11-20", "128.75", "paid_cleared"),
          occurrence(2, "Alex's prescription", "2026-11-25", "25.00", "paid_pending"),
          occurrence(1, "Credit card minimum", "2026-11-22", "65.00"),
        ],
      },
      {
        start: "2026-11-27",
        end: "2026-12-03",
        starting_balance: "1750.27",
        incoming: "1422.97",
        unpaid: "2255.60",
        pending_withdrawal: "0.00",
        overdue: "0.00",
        remaining: "917.64",
        paychecks: [
          paycheck(1, "Alex", "2026-11-27", "838.08", {
            weeks: [{ week_start: "2026-11-15", hours: "44.50", is_default: false }],
            gross: "1019.38",
            uses_default_hours: false,
          }),
          paycheck(2, "Sam", "2026-11-27", "584.89", {
            weeks: [{ week_start: "2026-11-15", hours: "36.00", is_default: true }],
          }),
        ],
        bills: [occurrence(4, "Rent", "2026-12-01", "1450.00")],
      },
      {
        start: "2026-12-04",
        end: "2026-12-10",
        starting_balance: "917.64",
        incoming: "0.00",
        unpaid: "967.64",
        pending_withdrawal: "0.00",
        overdue: "0.00",
        remaining: "-50.00",
        paychecks: [],
        bills: [occurrence(5, "Car insurance", "2026-12-05", "967.64")],
      },
    ],
  };
}

function setup({ summaryResponse = { body: summary() }, routes = {} } = {}) {
  const calls = mockApi({
    "/health": { body: { status: "ok" } },
    "/settings": { body: { budget_anchor_payday: "2026-11-06", budget_weeks_per_period: 1 } },
    "/earners": { body: EARNERS },
    "GET /summary": summaryResponse,
    "GET /occurrences": { body: [] },
    "POST /balances": ({ body }) => ({ status: 201, body: { id: 2, ...body, recorded_at: "x" } }),
    "PUT /earners/2/hours/2026-11-15": ({ body }) => ({ body: { earner_id: 2, week_start: "2026-11-15", ...body } }),
    "DELETE /earners/1/hours/2026-11-15": { status: 204 },
    ...routes,
  });
  renderApp("/?open=paychecks");
  return { writes: () => calls.filter((call) => call.method !== "GET"), calls };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 26, 9, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

const paychecks = () => screen.getByRole("region", { name: "Paychecks" });
const weeksPanel = () => screen.getByRole("region", { name: "Weeks ahead" });

describe("paychecks panel", () => {
  const takeHomeFields = () => within(paychecks()).queryAllByLabelText("Take-home this check");

  it("opens from the old Week address on the next week with a paycheck still to come", async () => {
    const { calls } = setup();

    await waitFor(() => expect(paychecks()).toHaveTextContent("Next weekFri, Nov 27 – Thu, Dec 3"));
    expect(takeHomeFields()).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Paychecks" })).toHaveAttribute("aria-pressed", "true");
    expect(calls.find((call) => call.path === "/summary").query).toEqual({ windows: "13" });
  });

  it("goes back to this week, whose paychecks are already in the balance and can't be edited", async () => {
    setup();
    await waitFor(() => expect(takeHomeFields()).toHaveLength(2));

    await userEvent.click(within(paychecks()).getByRole("button", { name: "Earlier week" }));

    expect(paychecks()).toHaveTextContent("This weekFri, Nov 20 – Thu, Nov 26");
    expect(within(paychecks()).getByText("Already in your bank balance")).toBeInTheDocument();
    expect(within(paychecks()).queryByRole("textbox")).not.toBeInTheDocument();
    expect(paychecks()).toHaveTextContent("Use › to set hours or take-home for a later paycheck.");
    expect(within(paychecks()).getByRole("button", { name: "Earlier week" })).toBeDisabled();
  });

  it("moves through weeks on its own and keeps Weeks ahead in step", async () => {
    setup();
    await waitFor(() => expect(takeHomeFields()).toHaveLength(2));

    await userEvent.click(within(paychecks()).getByRole("button", { name: "Later week" }));

    expect(paychecks()).toHaveTextContent("Week aheadFri, Dec 4 – Thu, Dec 10");
    expect(screen.getByRole("button", { name: "Fri, Dec 4 – Thu, Dec 10" })).toHaveAttribute("aria-pressed", "true");
    expect(within(paychecks()).getByRole("button", { name: "Later week" })).toBeDisabled();
  });

  it("still lets you pick a week with the Weeks ahead panel closed", async () => {
    globalThis.localStorage.setItem("calendar.weeksAhead", "hidden");
    setup();
    await waitFor(() => expect(takeHomeFields()).toHaveLength(2));

    await userEvent.click(within(paychecks()).getByRole("button", { name: "Later week" }));

    expect(paychecks()).toHaveTextContent("Fri, Dec 4 – Thu, Dec 10");
    const highlighted = screen.getAllByRole("button", { name: /in the week you chose/ });
    expect(highlighted.map((day) => day.getAttribute("aria-label").split(":")[0])).toEqual(["Friday, December 4", "Saturday, December 5"]);
  });

  it("follows the week chosen in Weeks ahead", async () => {
    setup();

    await userEvent.click(await screen.findByRole("button", { name: "Fri, Dec 4 – Thu, Dec 10" }));

    expect(paychecks()).toHaveTextContent("Fri, Dec 4 – Thu, Dec 10");
    expect(screen.getByRole("button", { name: "Fri, Dec 4 – Thu, Dec 10" }).closest("tr")).toHaveClass("is-selected");
  });

  it("closes with its toggle and stays closed on the next visit", async () => {
    setup();
    await screen.findByRole("region", { name: "Paychecks" });

    await userEvent.click(screen.getByRole("button", { name: "Paychecks" }));

    expect(screen.queryByRole("region", { name: "Paychecks" })).not.toBeInTheDocument();
    expect(globalThis.localStorage.getItem("calendar.paychecks")).toBe("hidden");
  });
});

describe("hours", () => {
  async function openNextWeek() {
    await userEvent.click(await screen.findByRole("button", { name: "Fri, Nov 27 – Thu, Dec 3" }));
    return screen.getByRole("region", { name: "Paychecks" });
  }

  it("shows usual hours as an estimate until real hours are entered", async () => {
    setup();
    const pay = await openNextWeek();

    const sam = within(pay).getByText("Sam").closest("li");

    expect(within(sam).getByText("Estimate")).toBeInTheDocument();
    expect(within(sam).getByLabelText(/Hours, week of/)).toHaveAttribute("placeholder", "36 (usual)");
    expect(within(sam).getByRole("button", { name: "Save hours" })).toBeDisabled();
  });

  it("saves hours for a week", async () => {
    const { writes } = setup();
    const sam = within(await openNextWeek()).getByText("Sam").closest("li");

    await userEvent.type(within(sam).getByLabelText(/Hours, week of/), "40");
    await userEvent.click(within(sam).getByRole("button", { name: "Save hours" }));

    expect(writes()).toEqual([
      expect.objectContaining({ method: "PUT", path: "/earners/2/hours/2026-11-15", body: { hours: "40" } }),
    ]);
  });

  it("rejects impossible hours", async () => {
    const { writes } = setup();
    const sam = within(await openNextWeek()).getByText("Sam").closest("li");

    await userEvent.type(within(sam).getByLabelText(/Hours, week of/), "170");

    expect(within(sam).getByText("Enter hours from 0 to 168.")).toBeInTheDocument();
    expect(within(sam).getByRole("button", { name: "Save hours" })).toBeDisabled();
    expect(writes()).toEqual([]);
  });

  it("goes back to usual hours", async () => {
    const { writes } = setup();
    const alex = within(await openNextWeek()).getByText("Alex").closest("li");

    expect(within(alex).getByLabelText(/Hours, week of/)).toHaveValue("44.5");
    await userEvent.click(within(alex).getByRole("button", { name: "Use usual hours" }));

    expect(writes()).toEqual([expect.objectContaining({ method: "DELETE", path: "/earners/1/hours/2026-11-15" })]);
  });
});

describe("take-home amount", () => {
  async function samsPaycheck(routes) {
    const result = setup({ routes });
    await userEvent.click(await screen.findByRole("button", { name: "Fri, Nov 27 – Thu, Dec 3" }));
    await waitFor(() => expect(paychecks()).toHaveTextContent("Fri, Nov 27 – Thu, Dec 3"));
    return { ...result, sam: within(screen.getByRole("region", { name: "Paychecks" })).getByText("Sam").closest("li") };
  }

  it("starts blank, showing the calculated estimate", async () => {
    const { sam } = await samsPaycheck();

    const input = within(sam).getByLabelText("Take-home this check");
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("placeholder", "$584.89");
    expect(input).toHaveAccessibleDescription(/Estimated from hours and pay/);
    expect(within(sam).getByRole("button", { name: "Save amount" })).toBeDisabled();
  });

  it("saves a typed amount, accepting $ and commas", async () => {
    const { sam, writes } = await samsPaycheck({
      "PUT /earners/2/paychecks/2026-11-27": ({ body }) => ({ body: { earner_id: 2, payday: "2026-11-27", ...body } }),
    });

    await userEvent.type(within(sam).getByLabelText("Take-home this check"), "$1,200.50");
    await userEvent.click(within(sam).getByRole("button", { name: "Save amount" }));

    expect(writes()).toEqual([
      expect.objectContaining({ method: "PUT", path: "/earners/2/paychecks/2026-11-27", body: { net: "1200.50" } }),
    ]);
  });

  it("rejects amounts it can't read", async () => {
    const { sam, writes } = await samsPaycheck();

    await userEvent.type(within(sam).getByLabelText("Take-home this check"), "12.345");

    expect(within(sam).getByText("Enter an amount like 640 or 642.18.")).toBeInTheDocument();
    expect(within(sam).getByRole("button", { name: "Save amount" })).toBeDisabled();
    expect(writes()).toEqual([]);
  });

  it("shows a set amount, what the calculation would say, and a way back to it", async () => {
    const data = summary();
    data.windows[1].paychecks[1] = paycheck(2, "Sam", "2026-11-27", "700.00", {
      calculated_net: "584.89",
      net_overridden: true,
    });
    const { sam, writes } = await samsPaycheck({
      "GET /summary": { body: data },
      "DELETE /earners/2/paychecks/2026-11-27": { status: 204 },
    });

    expect(within(sam).getByText("$700.00")).toBeInTheDocument();
    expect(within(sam).getByText("Amount set by you")).toBeInTheDocument();
    expect(within(sam).getByLabelText("Take-home this check")).toHaveValue("700.00");
    expect(within(sam).getByText("Calculated from hours and pay: $584.89.")).toBeInTheDocument();

    await userEvent.click(within(sam).getByRole("button", { name: "Use calculated" }));

    expect(writes()).toEqual([
      expect.objectContaining({ method: "DELETE", path: "/earners/2/paychecks/2026-11-27" }),
    ]);
  });
});

describe("bank balance", () => {
  async function openBalanceForm() {
    await userEvent.click(await screen.findByRole("button", { name: "Update balance" }));
    return screen.getByRole("dialog", { name: "Update bank balance" });
  }

  it("records a balance on a non-payday without asking about pay", async () => {
    const { writes } = setup();
    const dialog = await openBalanceForm();

    expect(within(dialog).getByLabelText("Current bank balance")).toHaveFocus();
    expect(within(dialog).queryByRole("group")).not.toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("Current bank balance"), "$1,612.40");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save balance" }));

    expect(writes()).toEqual([
      expect.objectContaining({
        method: "POST",
        path: "/balances",
        body: { amount: "1612.40", as_of_date: "2026-11-26", includes_same_day_pay: null },
      }),
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("on a payday, requires an answer about whether that pay is included", async () => {
    const { writes } = setup();
    const dialog = await openBalanceForm();
    await userEvent.type(within(dialog).getByLabelText("Current bank balance"), "2400");
    await userEvent.clear(within(dialog).getByLabelText("As of"));
    await userEvent.type(within(dialog).getByLabelText("As of"), "2026-11-27");

    const question = within(dialog).getByRole("group", {
      name: /pay from Fri, Nov 27 for Alex already in this balance/,
    });
    await userEvent.click(within(dialog).getByRole("button", { name: "Save balance" }));
    expect(within(dialog).getByText("Choose whether that pay is already in this balance.")).toBeInTheDocument();
    expect(writes()).toEqual([]);

    await userEvent.click(within(question).getByRole("radio", { name: "No, not yet" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save balance" }));
    expect(writes()[0].body).toEqual({ amount: "2400", as_of_date: "2026-11-27", includes_same_day_pay: false });
  });

  it("names everyone paid that day", async () => {
    setup();
    const dialog = await openBalanceForm();

    await userEvent.clear(within(dialog).getByLabelText("As of"));
    await userEvent.type(within(dialog).getByLabelText("As of"), "2026-11-20");

    expect(within(dialog).getByRole("group", { name: /for Alex and Sam already in this balance/ })).toBeInTheDocument();
  });

  it("asks for an update when the balance is from before this budget week", async () => {
    const stale = summary({ asOf: "2026-11-19" });
    stale.windows.unshift({ ...stale.windows[0], start: "2026-11-13", end: "2026-11-19", paychecks: [], bills: [] });
    setup({ summaryResponse: { body: stale } });

    await waitFor(() => expect(weeksPanel()).toHaveTextContent("Entered for Thu, Nov 19, before this week started"));
    expect(within(weeksPanel()).getByRole("button", { name: "Update balance" })).toHaveClass("button-primary");
  });
});

describe("setup and errors", () => {
  it("asks for a first balance in Weeks ahead when none exists", async () => {
    setup({ summaryResponse: { status: 409, body: { detail: "Enter a bank balance first" } } });

    expect(await screen.findByText(/Enter what's in your bank account now/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enter balance" })).toBeInTheDocument();
    expect(paychecks()).toHaveTextContent("once your payday and bank balance are set up");
  });

  it("doesn't call a later week 'This week' when the balance is dated tomorrow", async () => {
    const tomorrow = summary({ asOf: "2026-11-27" });
    tomorrow.windows = tomorrow.windows.slice(1);
    setup({ summaryResponse: { body: tomorrow } });

    await waitFor(() => expect(paychecks()).toHaveTextContent("Week aheadFri, Nov 27 – Thu, Dec 3"));
  });

  it("asks for a new balance, shown in red when overdrawn, when it's too old to reach this week", async () => {
    const old = summary({ asOf: "2026-10-01", amount: "-42.17" });
    old.windows = old.windows.map((window, i) => ({ ...window, start: `2026-10-0${2 + i}`, end: `2026-10-0${2 + i}` }));
    setup({ summaryResponse: { body: old } });

    expect(await screen.findByText(/too long ago to work out this week/)).toBeInTheDocument();
    expect(within(weeksPanel()).getByText("-$42.17")).toHaveClass("is-negative");
    expect(within(weeksPanel()).getByRole("button", { name: "Update balance" })).toHaveClass("button-primary");
    expect(paychecks()).toHaveTextContent("Update your bank balance");
  });
});
