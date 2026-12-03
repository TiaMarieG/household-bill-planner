import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderApp } from "../test/render.jsx";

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
    "POST /balances": ({ body }) => ({ status: 201, body: { id: 2, ...body, recorded_at: "x" } }),
    "PUT /earners/2/hours/2026-11-15": ({ body }) => ({ body: { earner_id: 2, week_start: "2026-11-15", ...body } }),
    "DELETE /earners/1/hours/2026-11-15": { status: 204 },
    ...routes,
  });
  renderApp("/week");
  return { writes: () => calls.filter((call) => call.method !== "GET"), calls };
}

const summaryCard = () => screen.getByRole("region", { name: "Week summary" });
const definition = (term) => within(summaryCard()).getByText(term).nextElementSibling;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 26, 9, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("this week", () => {
  it("asks the API for the weeks it needs", async () => {
    const { calls } = setup();

    await screen.findByRole("heading", { level: 1, name: "This week" });

    expect(calls.find((call) => call.path === "/summary").query).toEqual({ windows: "13" });
  });

  it("shows the week as an equation", async () => {
    setup();

    expect(await screen.findByText("Fri, Nov 20 – Thu, Nov 26")).toBeInTheDocument();
    expect(definition("Bank balance")).toHaveTextContent("$1,840.27");
    expect(definition("Expected pay")).toHaveTextContent("$0.00");
    expect(definition("Bills")).toHaveTextContent("$90.00");
    expect(definition("Left after bills")).toHaveTextContent("$1,750.27");
  });

  it("explains money that's still processing", async () => {
    setup();

    expect(await screen.findByText(/\$25.00 still processing/)).toBeInTheDocument();
  });

  it("marks paychecks already in the bank balance and offers no hours editing for them", async () => {
    setup();

    const pay = await screen.findByRole("region", { name: "Paychecks" });

    expect(within(pay).getByText("Already in your bank balance")).toBeInTheDocument();
    expect(within(pay).queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("lists the week's bills most urgent first, with the overdue one flagged", async () => {
    setup();

    const bills = await screen.findByRole("region", { name: "Bills" });
    const names = within(bills).getAllByText(/./, { selector: ".panel-bill-name" }).map((el) => el.textContent);

    expect(names).toEqual(["Credit card minimum", "Alex's prescription", "Water & sewer"]);
    expect(within(bills).getByText("Overdue")).toBeInTheDocument();
    expect(within(bills).getByText("Due Sun, Nov 22")).toBeInTheDocument();
  });
});

describe("weeks ahead", () => {
  it("summarizes upcoming weeks and flags a short one", async () => {
    setup();

    const table = await screen.findByRole("table");
    const shortRow = within(table).getByRole("button", { name: "Fri, Dec 4 – Thu, Dec 10" }).closest("tr");

    expect(within(shortRow).getByText(/-\$50.00/)).toBeInTheDocument();
    expect(within(shortRow).getByText("(short)")).toBeInTheDocument();
    expect(within(table).getByRole("button", { name: "Fri, Nov 20 – Thu, Nov 26" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("shows a chosen week's details, then goes back", async () => {
    setup();

    await userEvent.click(await screen.findByRole("button", { name: "Fri, Nov 27 – Thu, Dec 3" }));

    expect(screen.getByRole("heading", { level: 1, name: "Week ahead" })).toBeInTheDocument();
    expect(definition("Left from last week")).toHaveTextContent("$1,750.27");
    expect(definition("Expected pay")).toHaveTextContent("$1,422.97");
    await userEvent.click(screen.getByRole("button", { name: "Back to this week" }));
    expect(screen.getByRole("heading", { level: 1, name: "This week" })).toBeInTheDocument();
  });

  it("says Short by for a week that runs out", async () => {
    setup();

    await userEvent.click(await screen.findByRole("button", { name: "Fri, Dec 4 – Thu, Dec 10" }));

    expect(definition("Short by")).toHaveTextContent("$50.00");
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

describe("choosing a week", () => {
  it("says what choosing a week is for, and moves focus to the week shown", async () => {
    setup();
    const ahead = await screen.findByRole("region", { name: "Weeks ahead" });
    expect(ahead).toHaveTextContent("Choose a week to see its bills and adjust its paychecks");

    await userEvent.click(within(ahead).getByRole("button", { name: "Fri, Nov 27 – Thu, Dec 3" }));

    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Week ahead" })).toHaveFocus());
  });
});

describe("take-home amount", () => {
  async function samsPaycheck(routes) {
    const result = setup({ routes });
    await userEvent.click(await screen.findByRole("button", { name: "Fri, Nov 27 – Thu, Dec 3" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Week ahead" })).toHaveFocus());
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

  it("warns when the balance is from before this budget week", async () => {
    const stale = summary({ asOf: "2026-11-19" });
    stale.windows.unshift({ ...stale.windows[0], start: "2026-11-13", end: "2026-11-19", paychecks: [], bills: [] });
    setup({ summaryResponse: { body: stale } });

    expect(await screen.findByText(/from before this budget week started/)).toBeInTheDocument();
    expect(screen.getByText("As of Thu, Nov 19")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update balance" })).toHaveClass("button-primary");
  });

  it("shows an overdrawn balance in red", async () => {
    setup({ summaryResponse: { body: summary({ amount: "-42.17" }) } });

    const card = (await screen.findByRole("heading", { name: "Bank balance" })).closest("section");

    expect(within(card).getByText("-$42.17")).toHaveClass("is-negative");
  });
});

describe("setup and errors", () => {
  it("asks for a first balance when none exists", async () => {
    setup({ summaryResponse: { status: 409, body: { detail: "Enter a bank balance first" } } });

    expect(await screen.findByText(/Enter what's in your account now/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enter balance" })).toBeInTheDocument();
  });

  it("points to Settings when the payday isn't set", async () => {
    setup({ summaryResponse: { status: 409, body: { detail: "Set up household settings first" } } });

    const text = await screen.findByText(/Set your household payday in/);

    expect(within(text).getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
  });

  it("shows other errors with a retry", async () => {
    setup({ summaryResponse: { status: 500, body: { detail: "Database down" } } });

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load this week: Database down");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("doesn't call a later week 'This week' when the balance is dated tomorrow", async () => {
    const tomorrow = summary({ asOf: "2026-11-27" });
    tomorrow.windows = tomorrow.windows.slice(1);
    setup({ summaryResponse: { body: tomorrow } });

    expect(await screen.findByRole("heading", { level: 1, name: "Week ahead" })).toBeInTheDocument();
    expect(screen.getByText("Fri, Nov 27 – Thu, Dec 3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back to this week" })).not.toBeInTheDocument();
  });

  it("asks for a new balance when it's too old to reach this week", async () => {
    const old = summary({ asOf: "2026-10-01" });
    old.windows = old.windows.map((window, i) => ({ ...window, start: `2026-10-0${2 + i}`, end: `2026-10-0${2 + i}` }));
    setup({ summaryResponse: { body: old } });

    expect(await screen.findByText(/too old to project to this week/)).toBeInTheDocument();
  });
});
