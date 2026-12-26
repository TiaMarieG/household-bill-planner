import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderApp } from "../test/render.jsx";

const occurrence = (
  bill_id,
  name,
  due_date,
  amount,
  status = "unpaid",
  amount_overridden = false,
  autopay = false
) => ({
  bill_id,
  name,
  due_date,
  scheduled_date: due_date,
  amount,
  usual_amount: amount,
  status,
  amount_overridden,
  autopay,
  repeats: true,
  payment_url: null,
});

function novemberBills() {
  return [
    occurrence(1, "Rent", "2026-11-01", "1450.00", "paid_cleared"),
    occurrence(2, "Car payment", "2026-11-01", "389.12", "paid_cleared"),
    occurrence(3, "Internet", "2026-11-01", "79.99", "paid_pending"),
    occurrence(4, "Phone plan", "2026-11-01", "85.00", "unpaid", true),
    occurrence(5, "Streaming", "2026-11-01", "22.99", "paid_cleared"),
    occurrence(6, "Insurance", "2026-11-01", "18.50", "paid_cleared"),
    occurrence(7, "Electric", "2026-11-12", "96.40"),
  ];
}

const ALEX = { id: 1, name: "Alex", anchor_payday: "2026-11-06", weeks_per_period: 1 };

function setup({ path = "/?month=2026-11", bills = novemberBills(), occurrenceStatus = 200, routes = {} } = {}) {
  const state = { bills };
  const calls = mockApi({
    "/health": { body: { status: "ok" } },
    "/earners": { body: [ALEX] },
    "GET /occurrences": () => ({ status: occurrenceStatus, body: state.bills }),
    "GET /overdue": () => ({ body: state.bills.filter((bill) => bill.status === "unpaid" && bill.due_date < "2026-11-09") }),
    "GET /summary": { status: 409, body: { detail: "Record a bank balance first" } },
    ...routes,
  });
  renderApp(path);
  return { calls, state };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 9, 10, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

const dayButton = (date) => screen.getByRole("button", { name: new RegExp(`^${date}(:|$)`) });

describe("month grid", () => {
  it("requests every visible day, including spill-over days", async () => {
    const { calls } = setup();

    await screen.findByText("Electric");

    expect(calls.find((call) => call.path === "/occurrences").query).toEqual({
      start: "2026-11-01",
      end: "2026-12-05",
    });
  });

  it("counts every overdue bill above the month, with the total and the oldest date", async () => {
    setup();

    const stat = await screen.findByRole("button", { name: /^Overdue/ });
    expect(stat).toHaveTextContent("Overdue1 bill · $85.00Oldest due Sun, Nov 1. Show it");
    expect(screen.queryByText("Due this month")).not.toBeInTheDocument();
  });

  it("counts overdue bills from earlier months and jumps to the oldest", async () => {
    const october = occurrence(9, "Dentist", "2026-10-20", "120.00");
    setup({
      path: "/?month=2026-12",
      bills: [],
      routes: { "GET /overdue": { body: [october, occurrence(4, "Phone plan", "2026-11-01", "85.00")] } },
    });

    await userEvent.click(await screen.findByRole("button", { name: /^Overdue2 bills · \$205\.00/ }));

    expect(await screen.findByRole("heading", { level: 1, name: "October 2026" })).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Tuesday, October 20" })).toBeInTheDocument();
  });

  it("shows nothing above the month when nothing is overdue", async () => {
    setup({ bills: [occurrence(7, "Electric", "2026-11-12", "96.40")] });

    await screen.findByText("Electric");
    expect(screen.queryByRole("button", { name: /^Overdue/ })).not.toBeInTheDocument();
  });

  it("shows every bill on a crowded day, most urgent first", async () => {
    setup();

    await screen.findByText("Electric");
    const cell = dayButton("Sunday, November 1");

    const visible = within(cell).getAllByText(/./, { selector: ".day-bill-name" }).map((el) => el.textContent);
    expect(visible.slice(0, 3)).toEqual(["Phone plan", "Internet", "Car payment"]);
    expect(visible).toHaveLength(6);
    expect(within(cell).queryByText(/more$/)).not.toBeInTheDocument();
  });

  it("draws each bill as a bar in its status, with an icon only for overdue", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 5, 9, 0));
    setup();

    await screen.findByText("Electric");
    const bars = (label) =>
      [...dayButton(label).querySelectorAll(".day-bill")].map((bar) => [
        bar.className.replace("day-bill ", ""),
        bar.querySelector(".status-icon")?.getAttribute("class").replace("status-icon ", "") ?? null,
      ]);

    expect(bars("Sunday, November 1")).toHaveLength(6);
    expect(bars("Sunday, November 1").slice(0, 3)).toEqual([
      ["bill-overdue", "status-overdue"],
      ["bill-pending", null],
      ["bill-cleared", null],
    ]);
    expect(bars("Thursday, November 12")).toEqual([["bill-due", null]]);
    vi.useRealTimers();
  });

  it("shows each bill's amount next to its name, without cents when there are none", async () => {
    setup();

    await screen.findByText("Electric");
    const amounts = (label) =>
      within(dayButton(label))
        .getAllByText(/./, { selector: ".day-bill-amount" })
        .map((el) => el.textContent);

    expect(amounts("Sunday, November 1").slice(0, 3)).toEqual(["$85", "$79.99", "$389.12"]);
    expect(amounts("Thursday, November 12")).toEqual(["$96.40"]);
  });

  it("describes each day for screen readers", async () => {
    setup();

    await screen.findByText("Electric");

    expect(dayButton("Sunday, November 1")).toHaveAccessibleName(
      "Sunday, November 1: 6 bills, $2,045.60, 1 overdue"
    );
    expect(dayButton("Monday, November 9")).toHaveAccessibleName("Monday, November 9: today");
  });

  it("marks paydays", async () => {
    setup();

    await screen.findByText("Electric");

    expect(dayButton("Friday, November 6")).toHaveAccessibleName("Friday, November 6: payday for Alex");
  });

  it("moves between months and keeps the month in the address", async () => {
    const { calls } = setup();
    await screen.findByText("Electric");

    await userEvent.click(screen.getByRole("button", { name: "Next month" }));

    expect(screen.getByRole("heading", { level: 1, name: "December 2026" })).toBeInTheDocument();
    await waitFor(() => expect(calls.at(-1).query).toEqual({ start: "2026-11-29", end: "2027-01-02" }));
    expect(screen.getByRole("button", { name: "Today" })).toBeEnabled();
  });

  it("falls back to the current month for an invalid month in the address", async () => {
    setup({ path: "/?month=2026-13" });

    expect(await screen.findByRole("heading", { level: 1, name: "November 2026" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Today" })).toBeDisabled();
  });

  it("shows an error with a retry button when bills can't load", async () => {
    setup({ occurrenceStatus: 500 });

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load bills");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("says so when a month has no bills", async () => {
    setup({ bills: [] });

    expect(await screen.findByText("No bills due this month.")).toBeInTheDocument();
  });
});

describe("day panel", () => {
  async function openFirst() {
    await screen.findByText("Electric");
    await userEvent.click(dayButton("Sunday, November 1"));
    return screen.getByRole("dialog", { name: "Sunday, November 1" });
  }

  it("marks autopay bills in the day and in the panel", async () => {
    const gym = occurrence(8, "Gym", "2026-11-15", "34.99", "paid_pending", false, true);
    const water = occurrence(9, "Water", "2026-11-15", "40.00");
    setup({ bills: [gym, water] });
    await screen.findByText("Water");
    await userEvent.click(dayButton("Sunday, November 15"));

    const panel = screen.getByRole("dialog", { name: "Sunday, November 15" });
    const names = [...panel.querySelectorAll(".panel-bill-name")].map((el) => el.textContent);
    expect(names).toEqual(["Water", "GymAutopay"]);
    const marks = dayButton("Sunday, November 15").querySelectorAll(".autopay-mark");
    expect(marks).toHaveLength(1);
    expect(marks[0].closest(".day-bill")).toHaveTextContent("Gym");
  });

  it("shows savings transfers in their own color until they're moved", async () => {
    const savings = { ...occurrence(8, "Savings: Vacation", "2026-11-20", "50.00"), savings_goal_id: 2 };
    const moved = { ...occurrence(9, "Savings: Emergency fund", "2026-11-20", "100.00", "paid_cleared"), savings_goal_id: 1 };
    setup({ bills: [savings, moved, occurrence(10, "Water", "2026-11-20", "40.00")] });
    await screen.findByText("Water");

    const bars = [...dayButton("Friday, November 20").querySelectorAll(".day-bill")];
    expect(bars.map((bar) => [bar.textContent.split("$")[0], bar.className])).toEqual([
      ["Savings: Vacation", "day-bill bill-due is-savings"],
      ["Water", "day-bill bill-due"],
      ["Savings: Emergency fund", "day-bill bill-cleared"],
    ]);
  });

  it("shows upcoming autopay as scheduled rather than due or processing", async () => {
    const gym = occurrence(8, "Gym", "2026-11-20", "34.99", "unpaid", false, true);
    const water = occurrence(9, "Water", "2026-11-20", "40.00");
    setup({ bills: [gym, water] });
    await screen.findByText("Water");

    const bars = dayButton("Friday, November 20").querySelectorAll(".day-bill");
    expect([...bars].map((bar) => [bar.textContent.split("$")[0], bar.className])).toEqual([
      ["Water", "day-bill bill-due"],
      ["Gym", "day-bill bill-scheduled"],
    ]);
    await userEvent.click(dayButton("Friday, November 20"));
    const panel = screen.getByRole("dialog", { name: "Friday, November 20" });
    const gymCard = within(panel).getByText("Gym").closest("li");
    expect(within(gymCard).getByText("Scheduled")).toBeInTheDocument();
    expect(within(within(panel).getByText("Water").closest("li")).getByText("Due")).toBeInTheDocument();
  });

  it("lists every bill for the day with the day's total", async () => {
    setup();

    const panel = await openFirst();

    const names = within(panel).getAllByText(/./, { selector: ".panel-bill-name" }).map((el) => el.textContent);
    expect(names).toEqual(["Phone plan", "Internet", "Car payment", "Insurance", "Rent", "Streaming"]);
    expect(within(panel).getByText("$2,045.60")).toBeInTheDocument();
    expect(within(panel).getByText("Overdue")).toBeInTheDocument();
    expect(within(panel).getByText("Processing", { selector: ".state-badge" })).toBeInTheDocument();
    expect(within(panel).getByRole("heading", { name: "Sunday, November 1" })).toHaveFocus();
  });

  it("saves a status change and keeps a one-off amount", async () => {
    const { calls, state } = setup({
      routes: {
        "PUT /bills/4/occurrences/2026-11-01": ({ body }) => {
          state.bills = state.bills.map((bill) => (bill.bill_id === 4 ? { ...bill, status: body.status } : bill));
          return { body: state.bills.find((bill) => bill.bill_id === 4) };
        },
      },
    });
    const panel = await openFirst();

    const phone = within(panel).getByRole("group", { name: "Status of Phone plan" });
    await userEvent.click(within(phone).getByRole("radio", { name: "Processing" }));

    const put = calls.find((call) => call.method === "PUT");
    expect(put.path).toBe("/bills/4/occurrences/2026-11-01");
    expect(put.body).toEqual({ status: "paid_pending", amount_override: "85.00" });
    await waitFor(() => expect(within(phone).getByRole("radio", { name: "Processing" })).toBeChecked());
  });

  it("sends no override for a bill at its normal amount", async () => {
    const { calls } = setup({ routes: { "PUT /bills/1/occurrences/2026-11-01": { body: {} } } });
    const panel = await openFirst();

    const rent = within(panel).getByRole("group", { name: "Status of Rent" });
    await userEvent.click(within(rent).getByRole("radio", { name: "Unpaid" }));

    expect(calls.find((call) => call.method === "PUT").body).toEqual({ status: "unpaid", amount_override: null });
  });

  it("shows an error when a status change fails", async () => {
    setup({ routes: { "PUT /bills/1/occurrences/2026-11-01": { status: 500, body: { detail: "Database down" } } } });
    const panel = await openFirst();

    const rent = within(panel).getByRole("group", { name: "Status of Rent" });
    await userEvent.click(within(rent).getByRole("radio", { name: "Unpaid" }));

    expect(await within(panel).findByRole("alert")).toHaveTextContent("Couldn't save: Database down");
  });

  const ADJUST_RENT = "PUT /bills/1/occurrences/2026-11-01/adjustment";
  const RENT_BILL = {
    id: 1,
    name: "Rent",
    amount: "1450.00",
    frequency: "months",
    interval_count: 1,
    anchor_date: "2026-01-01",
    until_date: null,
    autopay: false,
    is_active: true,
    savings_goal_id: null,
  };

  async function openRentEditor(routes = {}) {
    const result = setup({ routes: { "GET /bills/1": { body: RENT_BILL }, ...routes } });
    const panel = await openFirst();
    await userEvent.click(within(panel).getByRole("button", { name: "Edit Rent" }));
    const editor = screen.getByRole("dialog", { name: "Edit Rent" });
    const amount = await within(editor).findByLabelText("Amount");
    return { ...result, editor, amount };
  }

  it("changes the amount and day of only that date, starting from there", async () => {
    const { calls, state, editor, amount } = await openRentEditor({
      [ADJUST_RENT]: ({ body }) => {
        state.bills = state.bills.map((bill) =>
          bill.bill_id === 1 ? { ...bill, amount: "1500.00", amount_overridden: true, due_date: body.moved_to } : bill
        );
        return { body: {} };
      },
    });
    expect(within(editor).getByRole("radio", { name: "Only this date" })).toBeChecked();
    expect(editor).toHaveTextContent("Usually $1,450.00.");

    await userEvent.clear(amount);
    await userEvent.type(amount, "1500");
    fireEvent.change(within(editor).getByLabelText("Due date"), { target: { value: "2026-11-03" } });
    await userEvent.click(within(editor).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit Rent" })).not.toBeInTheDocument());
    expect(calls.find((call) => call.method === "PUT")).toMatchObject({
      path: "/bills/1/occurrences/2026-11-01/adjustment",
      body: { amount_override: "1500", moved_to: "2026-11-03" },
    });
    await userEvent.click(dayButton("Tuesday, November 3"));
    expect(await screen.findByRole("dialog", { name: "Tuesday, November 3" })).toHaveTextContent(
      "One-off amount · Moved from Sun, Nov 1"
    );
  });

  it("puts a date back to the bill's usual amount and day", async () => {
    const bills = [{
        ...occurrence(1, "Rent", "2026-11-03", "1500.00", "unpaid", true),
        scheduled_date: "2026-11-01",
        usual_amount: "1450.00",
      }];
    const { calls } = setup({
      bills,
      path: "/?month=2026-11&day=2026-11-03",
      routes: { "GET /bills/1": { body: RENT_BILL }, [ADJUST_RENT]: { body: {} } },
    });
    await userEvent.click(await screen.findByRole("button", { name: "Edit Rent" }));
    const editor = screen.getByRole("dialog", { name: "Edit Rent" });

    await userEvent.click(await within(editor).findByRole("button", { name: "Back to usual" }));
    await userEvent.click(within(editor).getByRole("button", { name: "Save changes" }));

    expect(calls.find((call) => call.method === "PUT").body).toEqual({ amount_override: null, moved_to: null });
  });

  it("won't move a date more than 60 days", async () => {
    const { calls, editor } = await openRentEditor();

    fireEvent.change(within(editor).getByLabelText("Due date"), { target: { value: "2027-11-03" } });
    await userEvent.click(within(editor).getByRole("button", { name: "Save changes" }));

    expect(within(editor).getByText("Choose a day within 60 days of the usual one.")).toBeInTheDocument();
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
  });

  it("shows only the full form for a bill that doesn't repeat", async () => {
    const { editor } = await openRentEditor({ "GET /bills/1": { body: { ...RENT_BILL, frequency: "once" } } });

    expect(within(editor).queryByRole("radio", { name: "Only this date" })).not.toBeInTheDocument();
    expect(within(editor).getByLabelText("Repeats")).toBeInTheDocument();
    expect(editor).toHaveTextContent("This is a one-time bill, so this is its only due date.");
  });

  it("labels one-time bills on the calendar and in the day's list", async () => {
    const bills = [
      { ...occurrence(8, "Registration", "2026-11-12", "96.00"), repeats: false },
      occurrence(7, "Electric", "2026-11-12", "96.40"),
    ];
    setup({ bills, path: "/?month=2026-11&day=2026-11-12" });

    const panel = await screen.findByRole("dialog", { name: "Thursday, November 12" });
    expect((await within(panel).findByText("Registration")).closest("li")).toHaveTextContent("One-time");
    expect(within(panel).getByText("Electric").closest("li")).not.toHaveTextContent("One-time");
    expect(within(dayButton("Thursday, November 12")).getAllByTitle("One-time bill")).toHaveLength(1);
  });

  it("changes the status of a moved date by its original date", async () => {
    const bills = [{ ...occurrence(7, "Electric", "2026-11-16", "96.40"), scheduled_date: "2026-11-12" }];
    const { calls } = setup({
      bills,
      path: "/?month=2026-11&day=2026-11-16",
      routes: { "PUT /bills/7/occurrences/2026-11-12": { body: {} } },
    });

    await userEvent.click(await screen.findByRole("radio", { name: "Processing" }));

    await waitFor(() => expect(calls.some((call) => call.path === "/bills/7/occurrences/2026-11-12")).toBe(true));
  });

  it("edits every date of a bill right from the day and refreshes the calendar", async () => {
    const { calls, state, editor, amount } = await openRentEditor({
      "PATCH /bills/1": ({ body }) => {
        state.bills = state.bills.map((bill) => (bill.bill_id === 1 ? { ...bill, amount: "1500.00" } : bill));
        return { body: { ...RENT_BILL, ...body } };
      },
    });
    await userEvent.click(within(editor).getByRole("radio", { name: "Every date" }));
    expect(editor).toHaveTextContent(
      "Changes every unpaid due date. Dates already paid or processing stay as they were."
    );
    expect(amount).not.toBeInTheDocument();

    await userEvent.clear(within(editor).getByLabelText("Amount"));
    await userEvent.type(within(editor).getByLabelText("Amount"), "1500");
    await userEvent.click(within(editor).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit Rent" })).not.toBeInTheDocument());
    expect(calls.find((call) => call.method === "PATCH")).toMatchObject({ path: "/bills/1", body: { amount: "1500" } });
    expect(
      await within(screen.getByRole("dialog", { name: "Sunday, November 1" })).findByText("$1,500.00")
    ).toBeInTheDocument();
  });

  it("closes only the editor with Escape, leaving the day open", async () => {
    await openRentEditor();

    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "Edit Rent" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Sunday, November 1" })).toBeInTheDocument();
  });

  it("keeps the editor open and says why when saving fails", async () => {
    const { editor, amount } = await openRentEditor({
      [ADJUST_RENT]: { status: 500, body: { detail: "Database down" } },
    });

    await userEvent.clear(amount);
    await userEvent.type(amount, "1500");
    await userEvent.click(within(editor).getByRole("button", { name: "Save changes" }));

    expect(await within(editor).findByRole("alert")).toHaveTextContent("Couldn't save: Database down");
  });

  it("says so when the bill can't be loaded for editing", async () => {
    setup({ routes: { "GET /bills/1": { status: 500, body: { detail: "Database down" } } } });
    const panel = await openFirst();

    await userEvent.click(within(panel).getByRole("button", { name: "Edit Rent" }));

    const editor = screen.getByRole("dialog", { name: "Edit Rent" });
    expect(await within(editor).findByRole("alert")).toHaveTextContent("Couldn't load the bill: Database down");
  });

  it("closes with Escape and returns focus to the day", async () => {
    setup();
    await openFirst();

    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(dayButton("Sunday, November 1")).toHaveFocus());
  });

  it("opens from the address so a refresh keeps it open", async () => {
    setup({ path: "/?month=2026-11&day=2026-11-12" });

    const panel = await screen.findByRole("dialog", { name: "Thursday, November 12" });

    expect(await within(panel).findByText("Electric")).toBeInTheDocument();
  });
});

describe("payment links", () => {
  const SITE = "https://example.com/pay";
  const linked = (...args) => ({ ...occurrence(...args), payment_url: SITE });

  it("shows Pay on an unpaid bill, and only a plain link once it's paid or on autopay", async () => {
    const bills = [
      linked(1, "Rent", "2026-11-12", "1450.00"),
      linked(2, "Car payment", "2026-11-12", "389.12", "paid_cleared"),
      linked(3, "Internet", "2026-11-12", "79.99", "unpaid", false, true),
      occurrence(7, "Electric", "2026-11-12", "96.40"),
    ];
    setup({ bills, path: "/?month=2026-11&day=2026-11-12" });

    const pay = await screen.findByRole("link", { name: /^Pay Rent/ });
    expect(pay).toHaveAttribute("href", SITE);
    expect(pay).toHaveAttribute("target", "_blank");
    expect(pay).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getAllByRole("link", { name: /^Open the site for/ })).toHaveLength(2);
    expect(screen.queryByRole("link", { name: /Electric/ })).not.toBeInTheDocument();
  });

  it("lists what's left to pay by hand, with overdue bills first, and drops one once it's marked", async () => {
    const all = [
      linked(4, "Phone plan", "2026-11-01", "85.00"),
      linked(7, "Electric", "2026-11-12", "96.40"),
      occurrence(3, "Internet", "2026-11-12", "79.99", "unpaid", false, true),
      occurrence(1, "Rent", "2026-11-12", "1450.00", "paid_cleared"),
    ];
    const { calls, state } = setup({
      bills: all,
      routes: {
        "GET /occurrences": ({ query }) => ({
          body: state.bills.filter((bill) => query.start <= bill.due_date && bill.due_date <= query.end),
        }),
        "PUT /bills/7/occurrences/2026-11-12": ({ body }) => {
          state.bills = state.bills.map((bill) => (bill.bill_id === 7 ? { ...bill, status: body.status } : bill));
          return { body: {} };
        },
      },
    });

    await userEvent.click(await screen.findByRole("button", { name: "To pay" }));
    const panel = screen.getByRole("region", { name: "To pay" });

    await within(panel).findByText("Electric");
    const names = within(panel).getAllByText(/./, { selector: ".panel-bill-name" }).map((el) => el.textContent);
    expect(names).toEqual(["Phone plan", "Electric"]);
    expect(panel).toHaveTextContent("2 bills · $181.40");
    expect(calls.some((call) => call.path === "/occurrences" && call.query.end === "2026-11-23")).toBe(true);

    const electric = within(panel).getByRole("group", { name: "Status of Electric" });
    await userEvent.click(within(electric).getByRole("radio", { name: "Processing" }));
    await waitFor(() => expect(within(panel).queryByText("Electric")).not.toBeInTheDocument());
  });

  it("says so when there's nothing to pay", async () => {
    setup({ bills: [], path: "/?month=2026-11&open=topay" });

    expect(await screen.findByText("Nothing to pay right now.")).toBeInTheDocument();
  });
});

describe("weeks ahead beside the calendar", () => {
  const budgetWeek = (start, end, remaining) => ({
    start,
    end,
    starting_balance: "1000.00",
    incoming: "800.00",
    unpaid: "300.00",
    pending_withdrawal: "0.00",
    overdue: "0.00",
    remaining,
    paychecks: [],
    bills: [],
  });

  const WINDOWS = [
    budgetWeek("2026-10-30", "2026-11-05", "412.00"),
    budgetWeek("2026-11-06", "2026-11-12", "250.00"),
    budgetWeek("2026-11-13", "2026-11-19", "-96.40"),
    budgetWeek("2026-11-20", "2026-11-26", "318.00"),
    budgetWeek("2026-11-27", "2026-12-03", "540.00"),
    budgetWeek("2026-12-04", "2026-12-10", "610.00"),
    budgetWeek("2026-12-11", "2026-12-17", "700.00"),
  ];

  const summaryBody = (overrides = {}) => ({
    balance: { id: 1, amount: "1000.00", as_of_date: "2026-11-03", includes_same_day_pay: null, recorded_at: "x" },
    paid_since_balance: [],
    windows: WINDOWS,
    ...overrides,
  });

  function weeksSetup({
    path = "/?month=2026-11",
    summaryResponse = { body: summaryBody() },
    routes = {},
  } = {}) {
    return setup({ path, routes: { "GET /summary": summaryResponse, ...routes } });
  }

  const panel = () => screen.findByRole("region", { name: "Weeks ahead" });
  const loadedPanel = async () => {
    await screen.findByText("This week", { selector: ".this-week" });
    return screen.getByRole("region", { name: "Weeks ahead" });
  };
  const highlighted = () =>
    screen
      .getAllByRole("button", { name: /in the week you chose/ })
      .map((button) => button.getAttribute("aria-label").split(":")[0]);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 3, 9, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.localStorage.clear();
  });

  const manyWeeks = (count, days = 7) =>
    Array.from({ length: count }, (_, index) => {
      const start = new Date(2026, 9, 30 + index * days);
      const end = new Date(2026, 9, 30 + index * days + days - 1);
      const iso = (date) =>
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      return budgetWeek(iso(start), iso(end), "100.00");
    });

  it("asks for the six weeks shown plus room for an older balance", async () => {
    const { calls } = weeksSetup();

    await loadedPanel();

    expect(screen.getByLabelText("Show")).toHaveValue("6");
    expect(calls.find((call) => call.path === "/summary").query).toEqual({ windows: "13" });
  });

  it("shows more weeks ahead when chosen, and remembers the choice", async () => {
    const { calls } = weeksSetup({
      summaryResponse: ({ query }) => ({ body: summaryBody({ windows: manyWeeks(Number(query.windows)) }) }),
    });
    const weeks = await loadedPanel();

    expect(within(weeks).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "4 weeks",
      "6 weeks",
      "8 weeks",
      "12 weeks",
    ]);
    await userEvent.selectOptions(within(weeks).getByLabelText("Show"), "8 weeks");

    expect(calls.filter((call) => call.path === "/summary").at(-1).query).toEqual({ windows: "15" });
    await waitFor(() => expect(within(weeks).getAllByRole("row")).toHaveLength(9));
    expect(globalThis.localStorage.getItem("calendar.weeksAheadRange")).toBe("8");
  });

  it("ignores a remembered choice that is no longer offered", async () => {
    globalThis.localStorage.setItem("calendar.weeksAheadRange", "26");
    weeksSetup();

    const weeks = await loadedPanel();

    expect(within(weeks).getByLabelText("Show")).toHaveValue("6");
  });

  it("starts with the remembered choice", async () => {
    globalThis.localStorage.setItem("calendar.weeksAheadRange", "4");
    weeksSetup({
      summaryResponse: ({ query }) => ({ body: summaryBody({ windows: manyWeeks(Number(query.windows)) }) }),
    });

    const weeks = await loadedPanel();

    expect(within(weeks).getByLabelText("Show")).toHaveValue("4");
    expect(within(weeks).getAllByRole("row")).toHaveLength(5);
  });

  it("counts weeks, not rows, when paydays are two weeks apart", async () => {
    globalThis.localStorage.setItem("calendar.weeksAheadRange", "8");
    weeksSetup({
      summaryResponse: ({ query }) => ({ body: summaryBody({ windows: manyWeeks(Number(query.windows), 14) }) }),
    });

    await screen.findByText("This period", { selector: ".this-week" });
    const weeks = screen.getByRole("region", { name: "Weeks ahead" });

    expect(within(weeks).getAllByRole("row")).toHaveLength(5);
  });

  it("shows six weeks from this one by default, with short weeks flagged", async () => {
    weeksSetup();

    const weeks = await loadedPanel();
    expect(within(weeks).getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "Week",
      "Pay",
      "Total",
      "Bills",
      "Left",
    ]);
    expect(within(weeks).getAllByRole("row")).toHaveLength(7);
    const thisWeek = within(weeks).getByText("This week").closest("tr");
    expect(within(thisWeek).getByText("$800")).toHaveAttribute("title", "$800.00");
    expect(within(thisWeek).getByText("$412")).toHaveAttribute("title", "$412.00");
    expect(within(weeks).getByText("This week").closest("tr")).toHaveTextContent("Oct 30");
    expect(within(weeks).getByText("(short)").closest("tr")).toHaveTextContent("Nov 13");
    expect(screen.getByRole("button", { name: "Weeks ahead" })).toHaveAttribute("aria-pressed", "true");
  });

  it("reads each week as one line: Pay, Total (last week's Left plus Pay), Bills, Left", async () => {
    weeksSetup();

    const row = (await loadedPanel()).querySelector("tbody tr");
    expect([...row.querySelectorAll("td")].map((cell) => [cell.textContent, cell.querySelector("span").title])).toEqual([
      ["$800", "$800.00"],
      ["$1,800", "$1,800.00"],
      ["$300", "$300.00"],
      ["$412", "$412.00"],
    ]);
    expect(within(row).getByRole("button", { name: "Fri, Oct 30 – Thu, Nov 5" })).toHaveTextContent("Oct 30");
  });

  it("shows the bank balance the weeks start from, with a way to update it", async () => {
    weeksSetup();

    const weeks = await loadedPanel();
    expect(weeks).toHaveTextContent("Bank balance $1,000.00");
    expect(weeks).toHaveTextContent("As of today.");
    expect(within(weeks).getByRole("button", { name: "Update balance" })).not.toHaveClass("button-primary");
  });

  const paid = (bill_id, name, amount) => ({ bill_id, name, due_date: "2026-11-02", amount });

  it("shows the balance exactly as entered and lists bills marked paid since, without taking them off", async () => {
    weeksSetup({
      summaryResponse: {
        body: summaryBody({ paid_since_balance: [paid(1, "Rent", "1450.00"), paid(2, "Water", "40.00")] }),
      },
    });

    const weeks = await loadedPanel();
    expect(weeks).toHaveTextContent("Bank balance $1,000.00");
    expect(weeks).toHaveTextContent(
      "Marked paid since you entered this balance: Rent ($1,450.00) and Water ($40.00). If your bank balance doesn't include them yet, update it."
    );
  });

  it("names three bills and counts the rest", async () => {
    const many = ["Rent", "Water", "Phone", "Gym", "Internet"].map((name, i) => paid(i + 1, name, "10.00"));
    weeksSetup({ summaryResponse: { body: summaryBody({ paid_since_balance: many }) } });

    expect(await loadedPanel()).toHaveTextContent(
      "Rent ($10.00), Water ($10.00), Phone ($10.00) and 2 more."
    );
  });

  it("says the balance includes them when asked", async () => {
    const { calls } = weeksSetup({
      summaryResponse: { body: summaryBody({ paid_since_balance: [paid(1, "Rent", "1450.00")] }) },
      routes: { "POST /balances/1/confirm": { body: {} } },
    });

    const weeks = await loadedPanel();
    await userEvent.click(within(weeks).getByRole("button", { name: "It's included" }));

    expect(calls.filter((call) => call.method !== "GET")).toEqual([
      expect.objectContaining({ method: "POST", path: "/balances/1/confirm" }),
    ]);
  });

  it("has no reminder when nothing was marked paid since", async () => {
    weeksSetup();

    expect(await loadedPanel()).not.toHaveTextContent("Marked paid since");
  });

  it("explains in plain words what's in this week's bills that the bank doesn't show yet", async () => {
    const windows = [{ ...WINDOWS[0], pending_withdrawal: "190.00", overdue: "18.50" }, ...WINDOWS.slice(1)];
    weeksSetup({ summaryResponse: { body: summaryBody({ windows }) } });

    const weeks = await loadedPanel();
    expect(weeks).toHaveTextContent(
      "This week's bills include $190.00 you've paid that hasn't left your bank account yet, and $18.50 overdue from earlier weeks."
    );
  });

  it("says Bills include savings transfers", async () => {
    weeksSetup();

    expect(await loadedPanel()).toHaveTextContent("Bills include savings transfers.");
  });

  it("asks for a first bank balance in the panel when there isn't one", async () => {
    weeksSetup({ summaryResponse: { status: 409, body: { detail: "Record a bank balance first" } } });

    const weeks = await panel();
    expect(await within(weeks).findByText(/Enter what's in your bank account now/)).toBeInTheDocument();
    expect(within(weeks).getByRole("button", { name: "Enter balance" })).toHaveClass("button-primary");
  });

  it("highlights the seven days of the week you choose, Friday through Thursday", async () => {
    weeksSetup();

    await userEvent.click(within(await loadedPanel()).getByRole("button", { name: /Nov 13 – Thu, Nov 19/ }));

    expect(highlighted()).toEqual([
      "Friday, November 13",
      "Saturday, November 14",
      "Sunday, November 15",
      "Monday, November 16",
      "Tuesday, November 17",
      "Wednesday, November 18",
      "Thursday, November 19",
    ]);
    expect(within(await loadedPanel()).getByRole("button", { name: /Nov 13 – Thu, Nov 19/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("clears the highlight when the same week is chosen again", async () => {
    weeksSetup();
    const week = within(await loadedPanel()).getByRole("button", { name: /Nov 13 – Thu, Nov 19/ });

    await userEvent.click(week);
    await userEvent.click(within(await loadedPanel()).getByRole("button", { name: /Nov 13 – Thu, Nov 19/ }));

    expect(screen.queryAllByRole("button", { name: /in the week you chose/ })).toEqual([]);
  });

  it("moves to the month a chosen week falls in when it isn't on screen", async () => {
    weeksSetup({ path: "/?month=2026-10" });

    await userEvent.click(within(await loadedPanel()).getByRole("button", { name: /Dec 4 – Thu, Dec 10/ }));

    expect(await screen.findByRole("heading", { level: 1, name: "December 2026" })).toBeInTheDocument();
    expect(highlighted()).toHaveLength(7);
  });

  it("keeps the highlight while a day's details are open", async () => {
    weeksSetup();
    await userEvent.click(within(await loadedPanel()).getByRole("button", { name: /Nov 13 – Thu, Nov 19/ }));

    await userEvent.click(dayButton("Thursday, November 12"));

    expect(screen.getByRole("dialog", { name: "Thursday, November 12" })).toBeInTheDocument();
    expect(highlighted()).toHaveLength(7);
  });

  it("hides with the toggle and remembers that in this browser", async () => {
    weeksSetup();
    await userEvent.click(within(await loadedPanel()).getByRole("button", { name: /Nov 13 – Thu, Nov 19/ }));

    await userEvent.click(screen.getByRole("button", { name: "Weeks ahead" }));

    expect(screen.queryByRole("region", { name: "Weeks ahead" })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /in the week you chose/ })).toEqual([]);
    expect(globalThis.localStorage.getItem("calendar.weeksAhead")).toBe("hidden");
  });

  it("stays hidden on the next visit once hidden", async () => {
    globalThis.localStorage.setItem("calendar.weeksAhead", "hidden");
    weeksSetup();

    await screen.findByText("Electric");
    expect(screen.queryByRole("region", { name: "Weeks ahead" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Weeks ahead" })).toHaveAttribute("aria-pressed", "false");
  });

  it("says what to set up when there's no payday yet", async () => {
    weeksSetup({ summaryResponse: { status: 409, body: { detail: "Set the household payday first" } } });

    const weeks = await panel();
    expect(await within(weeks).findByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
  });

});

describe("changing a status from the calendar with a modifier key", () => {
  const RENT = occurrence(1, "Rent", "2026-11-20", "1450.00");
  const WATER = occurrence(2, "Water", "2026-11-20", "40.00");

  function cycleSetup({ fail = false } = {}) {
    const result = setup({
      bills: [RENT, WATER],
      routes: {
        "PUT /bills/1/occurrences/2026-11-20": ({ body }) => {
          if (fail) return { status: 500, body: { detail: "Database down" } };
          result.state.bills = result.state.bills.map((bill) => (bill.bill_id === 1 ? { ...bill, ...body } : bill));
          return { body: { ...RENT, status: body.status } };
        },
      },
    });
    return result;
  }

  const bars = () => [...dayButton("Friday, November 20").querySelectorAll(".day-bill")];
  const bar = (name) => bars().find((element) => element.textContent.startsWith(name));
  const puts = (calls) => calls.filter((call) => call.method === "PUT").map((call) => call.body.status);

  async function modifierClick(user, key, element) {
    await user.keyboard(`{${key}>}`);
    await user.click(element);
    await user.keyboard(`{/${key}}`);
  }

  it("moves a bill to its next status with Alt + click, without opening the day", async () => {
    const user = userEvent.setup();
    const { calls } = cycleSetup();
    await screen.findByText("Water");

    await modifierClick(user, "Alt", bar("Rent"));

    expect(puts(calls)).toEqual(["paid_pending"]);
    expect(bar("Rent")).toHaveClass("bill-pending");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Rent, Processing");
  });

  it("goes back a step with Shift added, and accepts Ctrl", async () => {
    const user = userEvent.setup();
    const { calls } = cycleSetup();
    await screen.findByText("Water");

    await user.keyboard("{Shift>}");
    await modifierClick(user, "Control", bar("Rent"));
    await user.keyboard("{/Shift}");

    expect(puts(calls)).toEqual(["paid_cleared"]);
  });

  it("keeps the bars in place so repeated clicks keep changing the same bill", async () => {
    const user = userEvent.setup();
    const { calls } = cycleSetup();
    await screen.findByText("Water");
    const first = bars()[0];
    expect(first).toHaveTextContent("Rent");

    await modifierClick(user, "Alt", first);
    await modifierClick(user, "Alt", bars()[0]);

    await waitFor(() => expect(puts(calls)).toEqual(["paid_pending", "paid_cleared"]));
    expect(bars()[0]).toHaveTextContent("Rent");
    expect(bars()[0]).toHaveClass("bill-cleared");
  });

  it("still opens the day on a plain click", async () => {
    const user = userEvent.setup();
    const { calls } = cycleSetup();
    await screen.findByText("Water");

    await user.click(bar("Rent"));

    expect(screen.getByRole("dialog", { name: "Friday, November 20" })).toBeInTheDocument();
    expect(puts(calls)).toEqual([]);
  });

  it("puts the bill back and says why when saving fails", async () => {
    const user = userEvent.setup();
    cycleSetup({ fail: true });
    await screen.findByText("Water");

    await modifierClick(user, "Alt", bar("Rent"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't change Rent: Database down");
    await waitFor(() => expect(bar("Rent")).toHaveClass("bill-due"));
  });

  it("explains the shortcut under the calendar", async () => {
    cycleSetup();

    expect(await screen.findByText(/hold Alt or Ctrl/)).toHaveTextContent("Add Shift to go back.");
  });
});
