import { screen, waitFor, within } from "@testing-library/react";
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
  amount,
  status,
  amount_overridden,
  autopay,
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

  it("shows the three most urgent bills on a crowded day, then +N more", async () => {
    setup();

    await screen.findByText("Electric");
    const cell = dayButton("Sunday, November 1");

    const visible = within(cell).getAllByText(/./, { selector: ".day-bill-name" }).map((el) => el.textContent);
    expect(visible).toEqual(["Phone plan", "Internet", "Car payment"]);
    expect(within(cell).getByText("+3 more")).toBeInTheDocument();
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

    expect(bars("Sunday, November 1")).toEqual([
      ["bill-overdue", "status-overdue"],
      ["bill-pending", null],
      ["bill-cleared", null],
    ]);
    expect(bars("Thursday, November 12")).toEqual([["bill-due", null]]);
    vi.useRealTimers();
  });

  it("shows each visible bill's amount next to its name, without cents when there are none", async () => {
    setup();

    await screen.findByText("Electric");
    const amounts = (label) =>
      within(dayButton(label))
        .getAllByText(/./, { selector: ".day-bill-amount" })
        .map((el) => el.textContent);

    expect(amounts("Sunday, November 1")).toEqual(["$85", "$79.99", "$389.12"]);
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

  function weeksSetup({
    path = "/?month=2026-11",
    summaryResponse = { body: { balance: {}, windows: WINDOWS } },
  } = {}) {
    return setup({ path, routes: { "GET /summary": summaryResponse } });
  }

  const panel = () => screen.findByRole("region", { name: "Weeks ahead" });
  const loadedPanel = async () => {
    await screen.findByText("This week", { selector: ".this-week" });
    return screen.getByRole("region", { name: "Weeks ahead" });
  };
  const funds = () => screen.getByRole("region", { name: /^(This week|Week ahead)$/ });
  const amount = (term) => within(funds()).getByText(term).nextElementSibling;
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

  it("shows six weeks from this one by default, compact, with short weeks flagged", async () => {
    weeksSetup();

    const weeks = await loadedPanel();
    expect(within(weeks).queryByText("Starting")).not.toBeInTheDocument();
    expect(within(weeks).getByRole("columnheader", { name: "Pay" })).toBeInTheDocument();
    expect(within(weeks).getAllByRole("row")).toHaveLength(7);
    const thisWeek = within(weeks).getByText("This week").closest("tr");
    expect(within(thisWeek).getByText("$800")).toHaveAttribute("title", "$800.00");
    expect(within(thisWeek).getByText("$412")).toHaveAttribute("title", "$412.00");
    expect(within(weeks).getByText("This week").closest("tr")).toHaveTextContent("Oct 30 – Nov 5");
    expect(within(weeks).getByText("(short)").closest("tr")).toHaveTextContent("Nov 13 – Nov 19");
    expect(screen.getByRole("button", { name: "Weeks ahead" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows this week's funds above the calendar", async () => {
    weeksSetup();

    await loadedPanel();
    expect(funds()).toHaveTextContent("Fri, Oct 30 – Thu, Nov 5");
    expect(amount("Bank balance")).toHaveTextContent("$1,000.00");
    expect(amount("Expected pay")).toHaveTextContent("$800.00");
    expect(amount("Bills")).toHaveTextContent("$300.00");
    expect(amount("Left after bills")).toHaveTextContent("$412.00");
  });

  it("follows the week you choose, saying when it runs short", async () => {
    weeksSetup();

    await userEvent.click(within(await loadedPanel()).getByRole("button", { name: /Nov 13 – Thu, Nov 19/ }));

    expect(screen.getByRole("region", { name: "Week ahead" })).toHaveTextContent("Fri, Nov 13 – Thu, Nov 19");
    expect(amount("Left from last week")).toHaveTextContent("$1,000.00");
    expect(amount("Short by")).toHaveTextContent("$96.40");
  });

  it("shows savings transfers as their own line, taken out of the week's bills", async () => {
    const windows = [{ ...WINDOWS[0], unpaid: "300.00", savings: "100.00" }, ...WINDOWS.slice(1)];
    weeksSetup({ summaryResponse: { body: { balance: {}, windows } } });

    await loadedPanel();
    expect(amount("Bills")).toHaveTextContent("$200.00");
    expect(amount("Savings")).toHaveTextContent("$100.00");
    expect(amount("Left after bills")).toHaveTextContent("$412.00");
  });

  it("explains money that's still processing in the week's bills", async () => {
    const windows = [{ ...WINDOWS[0], unpaid: "275.00", pending_withdrawal: "25.00" }, ...WINDOWS.slice(1)];
    weeksSetup({ summaryResponse: { body: { balance: {}, windows } } });

    await loadedPanel();
    expect(amount("Bills")).toHaveTextContent("$300.00");
    expect(within(funds()).getByText(/\$25.00 still processing/)).toBeInTheDocument();
  });

  it("says when the bank balance already has bills cleared since it was entered", async () => {
    const body = {
      balance: { amount: "1300.00" },
      current_balance: "1000.00",
      cleared_since_balance: "300.00",
      cleared_since_count: 2,
      windows: WINDOWS,
    };
    weeksSetup({ summaryResponse: { body } });

    await loadedPanel();
    expect(funds()).toHaveTextContent(
      "Bank balance is the $1,300.00 you entered, minus $300.00 marked Paid – cleared since."
    );
  });

  it("keeps showing this week's funds with the weeks-ahead panel hidden", async () => {
    globalThis.localStorage.setItem("calendar.weeksAhead", "hidden");
    weeksSetup();

    expect(await screen.findByRole("region", { name: "This week" })).toHaveTextContent("$412.00");
  });

  it("points to setup above the calendar only while the weeks-ahead panel is hidden", async () => {
    globalThis.localStorage.setItem("calendar.weeksAhead", "hidden");
    weeksSetup({ summaryResponse: { status: 409, body: { detail: "Set the household payday first" } } });

    const note = await screen.findByText(/to see what's left this week/);
    expect(within(note).getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    await userEvent.click(screen.getByRole("button", { name: "Weeks ahead" }));

    expect(await within(await panel()).findByRole("link", { name: "Settings" })).toBeInTheDocument();
    expect(screen.queryByText(/to see what's left this week/)).not.toBeInTheDocument();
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

  it("asks for a bank balance above the calendar when there isn't one", async () => {
    weeksSetup({ summaryResponse: { status: 409, body: { detail: "Record a bank balance first" } } });

    const weeks = await panel();
    expect(await within(weeks).findByText(/Enter your bank balance above the calendar/)).toBeInTheDocument();
    const card = screen.getByRole("region", { name: "Bank balance" });
    expect(within(card).getByRole("button", { name: "Enter balance" })).toHaveClass("button-primary");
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
