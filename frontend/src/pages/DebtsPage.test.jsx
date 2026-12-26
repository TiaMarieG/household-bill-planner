import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderApp } from "../test/render.jsx";

const debt = (id, name, overrides = {}) => ({
  id,
  name,
  kind: "credit_card",
  apr: "24.99",
  annual_fee: null,
  annual_fee_month: null,
  credit_limit: null,
  original_balance: null,
  bill_id: null,
  payments_start: null,
  paid_off_on: null,
  closed_on: null,
  bill_name: null,
  statement_balance: "1000.00",
  statement_date: "2026-11-21",
  payments_since_statement: "0.00",
  estimated_interest: "0.00",
  current_balance: "1000.00",
  balance_is_estimate: false,
  statement_is_stale: false,
  monthly_payment: "50.00",
  in_repayment: true,
  payment_covers_interest: true,
  interest_next_12_months: "200.00",
  next_fee_on: null,
  payment_to_clear_before_fee: null,
  utilization_percent: null,
  paid_off_percent: null,
  ...overrides,
});

const VISA = debt(1, "Rewards Visa", {
  annual_fee: "95.00",
  annual_fee_month: 3,
  next_fee_on: "2027-03-01",
  payment_to_clear_before_fee: "746.87",
  credit_limit: "6000.00",
  utilization_percent: "35.7",
  current_balance: "2140.00",
  monthly_payment: "65.00",
  bill_id: 10,
  bill_name: "Credit card minimum",
});
const STORE = debt(2, "Store card", { current_balance: "418.36", apr: "29.99", bill_id: 11, bill_name: "Store card minimum" });
const CAR = debt(3, "Car loan", {
  kind: "loan",
  apr: "4.90",
  current_balance: "14854.17",
  balance_is_estimate: true,
  estimated_interest: "33.62",
  statement_balance: "14820.55",
  original_balance: "24000.00",
  paid_off_percent: "38.1",
  bill_id: 12,
  bill_name: "Car payment",
});
const STUDENT = debt(4, "Student loan", { kind: "loan", apr: "6.80", current_balance: "18400.00", monthly_payment: null, statement_is_stale: true });

const plan = (order, ids, interest, fees, freeOn) => ({
  order,
  debt_ids: ids,
  paid_off_on: Object.fromEntries(ids.map((id) => [id, freeOn])),
  total_interest: interest,
  total_fees: fees,
  debt_free_on: freeOn,
});

function overview({ extra = "0.00", debts = [VISA, STORE, CAR, STUDENT], paidOff = [] } = {}) {
  const differs = extra !== "0.00";
  return {
    today: "2026-12-03",
    debts,
    totals: {
      total_debt: "35812.53",
      monthly_payments: "489.12",
      interest_next_12_months: "2559.90",
      fees_next_12_months: "95.00",
    },
    plans:
      debts.length === 0
        ? [plan("fees_then_balance", [], "0.00", "0.00", "2026-12-03"), plan("fees_then_apr", [], "0.00", "0.00", "2026-12-03")]
        : [
            plan("fees_then_balance", [1, 2, 3, 4], differs ? "5673.28" : "7678.35", differs ? "190.00" : "380.00", "2032-03-01"),
            plan("fees_then_apr", [1, 2, 4, 3], differs ? "5598.72" : "7678.35", differs ? "190.00" : "380.00", "2032-03-01"),
          ],
    paid_off: paidOff,
  };
}

const BILLS = [
  { id: 10, name: "Credit card minimum", is_active: true },
  { id: 11, name: "Store card minimum", is_active: true },
  { id: 12, name: "Car payment", is_active: true },
  { id: 13, name: "Student loan", is_active: true },
  { id: 14, name: "Rent", is_active: true },
  { id: 15, name: "Savings: Emergency fund", is_active: true, savings_goal_id: 1 },
];

function setup({ body = overview(), routes = {} } = {}) {
  const calls = mockApi({
    "/health": { body: { status: "ok" } },
    "GET /debts/overview": ({ query }) => ({ body: query.extra && query.extra !== "0" ? overview({ extra: query.extra }) : body }),
    "GET /bills": { body: BILLS },
    "POST /debts": ({ body }) => ({ status: 201, body: { id: 9, ...body } }),
    "PATCH /debts/1": ({ body }) => ({ body: { ...VISA, ...body } }),
    "PATCH /debts/3": ({ body }) => ({ body: { ...CAR, ...body } }),
    "PATCH /debts/5": ({ body }) => ({ body: { ...body } }),
    "DELETE /debts/2": { status: 204 },
    "POST /debts/1/balances": ({ body }) => ({ status: 201, body: { id: 1, ...body, recorded_at: "x" } }),
    "POST /debts/3/payments": ({ body }) => ({ status: 201, body: { id: 1, ...body, recorded_at: "x" } }),
    ...routes,
  });
  renderApp("/debts");
  return { calls, writes: () => calls.filter((call) => call.method !== "GET") };
}

const card = (name) => screen.getByRole("listitem", { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 9, 0));
});

afterEach(() => {
  vi.useRealTimers();
  globalThis.localStorage.clear();
});

describe("overview", () => {
  it("shows household totals", async () => {
    setup();

    await screen.findByText("Rewards Visa");
    expect(screen.getByText("Total debt").nextElementSibling).toHaveTextContent("$35,812.53");
    expect(screen.getByText("Annual fees, next 12 months").nextElementSibling).toHaveTextContent("$95.00");
  });

  it("lists debts in the default order with the reason for each place", async () => {
    setup();

    await screen.findByText("Rewards Visa");
    const names = screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
    expect(names).toEqual(["Rewards Visa", "Store card", "Car loan", "Student loan"]);
    expect(card("Rewards Visa")).toHaveTextContent("$95.00 annual fee posts in March. Paying $746.87 a month clears it first.");
    expect(card("Store card")).toHaveTextContent("Next smallest balance.");
    expect(within(card("Rewards Visa")).getByLabelText("Number 1 in payoff order")).toBeInTheDocument();
  });

  it("shows how a loan's balance was worked out, its progress, and card usage", async () => {
    setup();

    await screen.findByText("Car loan");
    expect(card("Car loan")).toHaveTextContent("≈$14,854.17");
    expect(card("Car loan")).toHaveTextContent("Statement $14,820.55 on Sat, Nov 21 · + ≈$33.62 interest");
    expect(within(card("Car loan")).getByRole("progressbar", { name: "Car loan paid off" })).toHaveAttribute("aria-valuenow", "38.1");
    expect(card("Rewards Visa")).toHaveTextContent("35.7% of $6,000.00");
    expect(card("Rewards Visa")).toHaveTextContent("new purchases not included");
  });

  it("warns about a debt with no bill and an old statement", async () => {
    setup();

    await screen.findByText("Student loan");
    expect(card("Student loan")).toHaveTextContent("No bill is linked");
    expect(card("Student loan")).toHaveTextContent("over 45 days old");
  });

  it("explains what to do with no debts", async () => {
    setup({ body: overview({ debts: [] }) });

    expect(await screen.findByText(/No open debts/)).toBeInTheDocument();
  });

  it("shows a load error with a retry", async () => {
    setup({ routes: { "GET /debts/overview": { status: 500, body: { detail: "Database down" } } } });

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load debts: Database down");
  });
});

describe("payoff order", () => {
  it("compares both orders and says when they come out the same", async () => {
    setup();

    await screen.findByText("Rewards Visa");
    const choice = screen.getByRole("radio", { name: /Fees first, then smallest balance/ }).closest("label");
    expect(choice).toHaveTextContent("Interest $7,678.35Fees $380.00Debt-free March 2032");
    expect(screen.getByText(/Both orders come out the same at these payments/)).toBeInTheDocument();
  });

  it("switches to highest APR, reorders the list and remembers the choice", async () => {
    setup();
    await screen.findByText("Rewards Visa");

    await userEvent.click(screen.getByRole("radio", { name: /Fees first, then highest APR/ }));

    const names = screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
    expect(names).toEqual(["Rewards Visa", "Store card", "Student loan", "Car loan"]);
    expect(card("Car loan")).toHaveTextContent("Next highest APR (4.9%).");
    expect(globalThis.localStorage.getItem("debts.order")).toBe("fees_then_apr");
  });

  it("recalculates with extra money each month and says which order saves more", async () => {
    const { calls } = setup();
    await screen.findByText("Rewards Visa");

    await userEvent.type(screen.getByLabelText("Extra per month"), "$100");

    await waitFor(() => expect(calls.some((call) => call.path === "/debts/overview" && call.query.extra === "100")).toBe(true));
    expect(await screen.findByText("Paying the highest APR next saves $74.56 in interest and fees.")).toBeInTheDocument();
    expect(globalThis.localStorage.getItem("debts.extra")).toBe("100");
  });

  it("says when the extra amount can't be read, and keeps the last good one", async () => {
    const { calls } = setup();
    await screen.findByText("Rewards Visa");

    await userEvent.type(screen.getByLabelText("Extra per month"), "abc");

    expect(screen.getByText("Enter an amount, like 150 or 150.00.")).toBeInTheDocument();
    expect(calls.filter((call) => call.path === "/debts/overview").every((call) => call.query.extra === "0")).toBe(true);
  });
});

describe("adding and editing", () => {
  it("adds a card with its fee, limit and bill, offering only bills not already linked", async () => {
    const { writes } = setup();
    await screen.findByText("Rewards Visa");

    await userEvent.click(screen.getByRole("button", { name: "Add debt" }));
    const dialog = screen.getByRole("dialog", { name: "Add debt" });
    const billChoices = within(within(dialog).getByLabelText("Paid by bill")).getAllByRole("option").map((o) => o.textContent);
    expect(billChoices).toEqual(["None", "Student loan", "Rent"]);

    await userEvent.type(within(dialog).getByLabelText("Name"), "Travel card");
    await userEvent.type(within(dialog).getByLabelText("APR"), "21.24");
    await userEvent.type(within(dialog).getByLabelText("Balance"), "$3,100.50");
    await userEvent.type(within(dialog).getByLabelText("Annual fee (optional)"), "250");
    await userEvent.selectOptions(within(dialog).getByLabelText("Fee posts in"), "June");
    await userEvent.type(within(dialog).getByLabelText("Credit limit (optional)"), "10,000");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add debt" }));

    expect(writes()[0]).toMatchObject({
      method: "POST",
      path: "/debts",
      body: {
        name: "Travel card",
        kind: "credit_card",
        apr: "21.24",
        balance: "3100.50",
        balance_as_of: "2026-12-03",
        annual_fee: "250",
        annual_fee_month: 6,
        credit_limit: "10000",
        bill_id: null,
      },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows loan fields for a loan and catches mistakes before sending", async () => {
    const { writes } = setup();
    await screen.findByText("Rewards Visa");
    await userEvent.click(screen.getByRole("button", { name: "Add debt" }));
    const dialog = screen.getByRole("dialog", { name: "Add debt" });

    await userEvent.click(within(dialog).getByRole("radio", { name: "Loan" }));
    expect(within(dialog).queryByLabelText("Annual fee (optional)")).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText("Payments start (optional)")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Add debt" }));

    expect(within(dialog).getByText("Enter a name.")).toBeInTheDocument();
    expect(within(dialog).getByText("Enter an APR from 0 to 100, like 24.99.")).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it("edits a debt without asking for its balance", async () => {
    const { writes } = setup();
    await screen.findByText("Car loan");

    await userEvent.click(screen.getByRole("button", { name: "Edit Car loan" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Car loan" });
    expect(within(dialog).queryByLabelText("Balance")).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText("Paid by bill")).toHaveValue("12");
    await userEvent.clear(within(dialog).getByLabelText("APR"));
    await userEvent.type(within(dialog).getByLabelText("APR"), "3.9");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(writes()[0]).toMatchObject({ method: "PATCH", path: "/debts/3", body: { apr: "3.9", bill_id: 12 } });
  });
});

describe("balances and payments", () => {
  it("records a new statement balance", async () => {
    const { writes } = setup();
    await screen.findByText("Rewards Visa");

    await userEvent.click(screen.getByRole("button", { name: "Update balance for Rewards Visa" }));
    const dialog = screen.getByRole("dialog", { name: "Update balance for Rewards Visa" });
    await userEvent.type(within(dialog).getByLabelText("Statement balance"), "2,075.11");
    fireEvent.change(within(dialog).getByLabelText("Statement date"), { target: { value: "2026-12-01" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Save balance" }));

    expect(writes()[0]).toMatchObject({ path: "/debts/1/balances", body: { amount: "2075.11", as_of_date: "2026-12-01" } });
  });

  it("logs an extra payment, explaining the linked bill already counts", async () => {
    const { writes } = setup();
    await screen.findByText("Car loan");

    await userEvent.click(screen.getByRole("button", { name: "Log a payment for Car loan" }));
    const dialog = screen.getByRole("dialog", { name: "Log a payment for Car loan" });
    expect(dialog).toHaveTextContent("That bill's payments count on their own.");
    await userEvent.type(within(dialog).getByLabelText("Payment"), "500");
    await userEvent.click(within(dialog).getByRole("button", { name: "Log payment" }));

    expect(writes()[0]).toMatchObject({ path: "/debts/3/payments", body: { amount: "500", paid_on: "2026-12-03" } });
  });

  it("won't log a zero payment or a future date", async () => {
    const { writes } = setup();
    await screen.findByText("Car loan");
    await userEvent.click(screen.getByRole("button", { name: "Log a payment for Car loan" }));
    const dialog = screen.getByRole("dialog", { name: "Log a payment for Car loan" });

    await userEvent.type(within(dialog).getByLabelText("Payment"), "0");
    fireEvent.change(within(dialog).getByLabelText("Paid on"), { target: { value: "2026-12-09" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Log payment" }));

    expect(within(dialog).getByText("Enter an amount, like 1,250.00.")).toBeInTheDocument();
    expect(within(dialog).getByText("The date can't be in the future.")).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });
});

describe("paying off and deleting", () => {
  it("marks a fee card paid off and closed, mentioning the fee and credit score", async () => {
    const { writes } = setup();
    await screen.findByText("Rewards Visa");

    await userEvent.click(screen.getByRole("button", { name: "Mark Rewards Visa paid off" }));
    const dialog = screen.getByRole("dialog", { name: "Mark Rewards Visa paid off?" });
    expect(dialog).toHaveTextContent("can lower credit scores for a while");
    await userEvent.click(within(dialog).getByRole("button", { name: "Paid off and closed" }));

    expect(writes()[0]).toMatchObject({ path: "/debts/1", body: { paid_off_on: "2026-12-03", closed_on: "2026-12-03" } });
  });

  it("lists paid-off debts and can close a card still open", async () => {
    const paid = { ...debt(5, "Old card"), paid_off_on: "2026-11-01", closed_on: null };
    const { writes } = setup({ body: overview({ paidOff: [paid] }) });

    const list = await screen.findByRole("region", { name: "Paid off" });
    expect(list).toHaveTextContent("Old card");
    expect(list).toHaveTextContent("Paid off Sun, Nov 1, still open");
    await userEvent.click(within(list).getByRole("button", { name: "Mark Old card closed" }));

    expect(writes()[0]).toMatchObject({ path: "/debts/5", body: { closed_on: "2026-12-03" } });
  });

  it("deletes only after confirming, offering paid off instead", async () => {
    const { writes } = setup();
    await screen.findByText("Store card");

    await userEvent.click(screen.getByRole("button", { name: "Delete Store card" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Store card?" });
    expect(within(dialog).getByRole("button", { name: "Mark paid off instead" })).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete permanently" }));

    expect(writes()[0]).toMatchObject({ method: "DELETE", path: "/debts/2" });
  });
});

describe("suggested extra from the weekly numbers", () => {
  const window = (start, end, remaining) => ({ start, end, remaining, starting_balance: "0", incoming: "0", unpaid: "0", pending_withdrawal: "0", overdue: "0", paychecks: [], bills: [] });
  const summary = (remainings) => ({
    balance: { amount: "1500.00" },
    windows: [
      window("2026-11-27", "2026-12-03", remainings[0]),
      window("2026-12-04", "2026-12-10", remainings[1]),
      window("2026-12-11", "2026-12-17", remainings[2]),
    ],
  });

  it("offers a monthly amount that keeps every week above $500, and fills it in", async () => {
    const { calls } = setup({ routes: { "GET /summary": { body: summary(["1500.00", "1700.00", "1900.00"]) } } });
    await screen.findByText("Rewards Visa");

    expect(await screen.findByText(/keeping every week above \$500\.00 through Thu, Dec 17/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Use $2,022.00 a month" }));

    expect(screen.getByLabelText("Extra per month")).toHaveValue("2022");
    await waitFor(() => expect(calls.some((call) => call.query.extra === "2022")).toBe(true));
  });

  it("offers a one-time payment to the first debt, opening Log payment with it filled in", async () => {
    setup({ routes: { "GET /summary": { body: summary(["1500.00", "1700.00", "1900.00"]) } } });
    await screen.findByText("Rewards Visa");

    await userEvent.click(await screen.findByRole("button", { name: "Or pay $1,000.00 toward Rewards Visa now" }));

    const dialog = screen.getByRole("dialog", { name: "Log a payment for Rewards Visa" });
    expect(within(dialog).getByLabelText("Payment")).toHaveValue("1000");
  });

  it("says there's no room when a coming week dips below the cushion", async () => {
    setup({ routes: { "GET /summary": { body: summary(["1000.00", "40.00", "900.00"]) } } });
    await screen.findByText("Rewards Visa");

    expect(
      await screen.findByText(/No room for extra right now: the week of Fri, Dec 4 is projected at \$40\.00/)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /a month$/ })).not.toBeInTheDocument();
  });

  it("asks for a bank balance when there are no weekly numbers", async () => {
    setup({ routes: { "GET /summary": { status: 409, body: { detail: "Record a bank balance first" } } } });
    await screen.findByText("Rewards Visa");

    expect(await screen.findByText(/Enter your bank balance on the calendar to get a suggestion/)).toBeInTheDocument();
  });
});

describe("history", () => {
  const VISA_ENTRIES = {
    payments: [
      { id: 21, amount: "500.00", paid_on: "2026-12-02", recorded_at: "2026-12-02T18:00:00Z" },
      { id: 20, amount: "75.00", paid_on: "2026-11-10", recorded_at: "2026-11-10T18:00:00Z" },
    ],
    balances: [
      { id: 31, amount: "2140.00", as_of_date: "2026-11-21", recorded_at: "2026-11-21T18:00:00Z" },
      { id: 30, amount: "2300.00", as_of_date: "2026-10-21", recorded_at: "2026-10-21T18:00:00Z" },
    ],
  };

  /** Open the Rewards Visa history on a fake API that remembers what was deleted. */
  async function openHistory(entries = VISA_ENTRIES, routes = {}) {
    const state = structuredClone(entries);
    const remove = (list, id) => () => {
      state[list] = state[list].filter((entry) => entry.id !== id);
      return { status: 204 };
    };
    const api = setup({
      routes: {
        "GET /debts/1/payments": () => ({ body: state.payments }),
        "GET /debts/1/balances": () => ({ body: state.balances }),
        "DELETE /debts/1/payments/21": remove("payments", 21),
        "DELETE /debts/1/balances/31": remove("balances", 31),
        ...routes,
      },
    });
    await userEvent.click(await screen.findByRole("button", { name: "History for Rewards Visa" }));
    const dialog = screen.getByRole("dialog", { name: "History for Rewards Visa" });
    await within(dialog).findByText("Statement balances");
    return { ...api, dialog };
  }

  it("says which statement is current and which payments it already includes", async () => {
    const { dialog } = await openHistory();

    expect(within(dialog).getAllByRole("listitem").map((item) => item.querySelector(".debt-history-entry").textContent)).toEqual([
      "$500.00 paid Wed, Dec 2",
      "$75.00 paid Tue, Nov 10In the statement",
      "$2,140.00 on Sat, Nov 21Current",
      "$2,300.00 on Wed, Oct 21",
    ]);
  });

  it("deletes a payment only after asking, then refreshes the debts", async () => {
    const { dialog, writes, calls } = await openHistory();
    const name = "$500.00 paid Wed, Dec 2";

    await userEvent.click(within(dialog).getByRole("button", { name: `Delete ${name}` }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Keep" }));
    expect(writes()).toEqual([]);

    const loads = calls.filter((call) => call.path === "/debts/overview").length;
    await userEvent.click(within(dialog).getByRole("button", { name: `Delete ${name}` }));
    await userEvent.click(within(dialog).getByRole("button", { name: `Yes, delete ${name}` }));

    expect(await within(dialog).findByText(`Deleted ${name}.`)).toHaveFocus();
    await waitFor(() => expect(within(dialog).queryByText(name)).not.toBeInTheDocument());
    expect(writes()).toMatchObject([{ method: "DELETE", path: "/debts/1/payments/21" }]);
    expect(calls.filter((call) => call.path === "/debts/overview").length).toBeGreaterThan(loads);
  });

  it("deletes a statement, and the one left becomes current and can't be deleted", async () => {
    const { dialog } = await openHistory();
    const name = "$2,140.00 on Sat, Nov 21";

    await userEvent.click(within(dialog).getByRole("button", { name: `Delete ${name}` }));
    await userEvent.click(within(dialog).getByRole("button", { name: `Yes, delete ${name}` }));

    expect(await within(dialog).findByText(/A debt needs one statement balance/)).toBeInTheDocument();
    const left = within(dialog).getByText("$2,300.00 on Wed, Oct 21").closest("li");
    expect(left).toHaveTextContent("Current");
    expect(within(left).queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps the entry and says why when deleting fails", async () => {
    const { dialog } = await openHistory(VISA_ENTRIES, {
      "DELETE /debts/1/payments/21": { status: 500, body: { detail: "Database down" } },
    });
    const name = "$500.00 paid Wed, Dec 2";

    await userEvent.click(within(dialog).getByRole("button", { name: `Delete ${name}` }));
    await userEvent.click(within(dialog).getByRole("button", { name: `Yes, delete ${name}` }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Couldn't delete it: Database down");
    expect(within(dialog).getByText(name)).toBeInTheDocument();
  });
});
