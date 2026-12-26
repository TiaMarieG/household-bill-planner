import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockApi, renderApp } from "../../test/render.jsx";

const bill = (id, name, overrides = {}) => ({
  id,
  name,
  amount: "100.00",
  frequency: "months",
  interval_count: 1,
  anchor_date: "2026-08-01",
  until_date: null,
  is_active: true,
  autopay: false,
  next_due_date: "2026-12-01",
  ...overrides,
});

function setup({ bills = defaultBills(), failWrites = false } = {}) {
  const state = { bills, nextId: 100 };
  const routes = {
    "/health": { body: { status: "ok" } },
    "GET /bills": ({ query }) => ({
      body: state.bills.filter((b) => query.include_inactive === "true" || b.is_active),
    }),
    "POST /bills": ({ body }) => {
      if (failWrites) return { status: 422, body: { detail: "Database said no" } };
      const created = bill(state.nextId++, body.name, { ...body, next_due_date: body.anchor_date });
      state.bills.push(created);
      return { status: 201, body: created };
    },
  };
  for (const id of [1, 2, 3, 4]) {
    routes[`PATCH /bills/${id}`] = ({ body }) => {
      if (failWrites) return { status: 422, body: { detail: "Database said no" } };
      state.bills = state.bills.map((b) => (b.id === id ? { ...b, ...body } : b));
      return { body: state.bills.find((b) => b.id === id) };
    };
    routes[`DELETE /bills/${id}`] = () => {
      state.bills = state.bills.filter((b) => b.id !== id);
      return { status: 204 };
    };
  }
  const calls = mockApi(routes);
  renderApp("/?open=bills");
  return { calls, state, writes: () => calls.filter((call) => call.method !== "GET") };
}

function defaultBills() {
  return [
    bill(1, "Rent", { amount: "1450.00" }),
    bill(4, "Internet", { amount: "79.99", autopay: true }),
    bill(2, "Medicine", {
      amount: "25.00",
      frequency: "days",
      interval_count: 28,
      anchor_date: "2026-10-09",
      next_due_date: "2026-12-04",
    }),
    bill(3, "Old gym", { amount: "34.99", is_active: false, next_due_date: null }),
  ];
}

const setDate = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("bill list", () => {
  it("shows each active bill with its schedule and next due date", async () => {
    setup();

    const rent = await screen.findByRole("listitem", { name: "Rent" });

    expect(within(rent).getByText("$1,450.00")).toBeInTheDocument();
        expect(rent).toHaveTextContent("Monthly on the 1st · Next Tue, Dec 1");
    expect(screen.getByRole("listitem", { name: "Medicine" })).toHaveTextContent("Every 4 weeks on Fridays");
    expect(screen.queryByText("Old gym")).not.toBeInTheDocument();
  });

  it("shows archived bills on request, with a Restore button", async () => {
    const { calls } = setup();
    await screen.findByText("Rent");

    await userEvent.click(screen.getByLabelText("Show archived bills"));

    const gym = await screen.findByRole("listitem", { name: "Old gym" });
    expect(within(gym).getByText("Archived")).toBeInTheDocument();
    expect(within(gym).getByRole("button", { name: "Restore Old gym" })).toBeInTheDocument();
    expect(calls.at(-1).query).toEqual({ include_inactive: "true" });
  });

  it("explains what to do when there are no bills", async () => {
    setup({ bills: [] });

    expect(await screen.findByText(/No bills yet/)).toBeInTheDocument();
  });
});

describe("adding a bill", () => {
  it("sends the new bill and shows it in the list", async () => {
    const { writes } = setup();
    await screen.findByText("Rent");

    await userEvent.click(screen.getByRole("button", { name: "Add bill" }));
    const dialog = screen.getByRole("dialog", { name: "Add bill" });
    expect(within(dialog).getByLabelText("Name")).toHaveFocus();
    await userEvent.type(within(dialog).getByLabelText("Name"), "  Internet ");
    await userEvent.type(within(dialog).getByLabelText("Amount"), "79.99");
    setDate("First due date", "2026-11-15");
    await userEvent.type(within(dialog).getByLabelText("Payment site (optional)"), "example.com/internet");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add bill" }));

    expect(writes()).toEqual([
      expect.objectContaining({
        method: "POST",
        body: {
          name: "Internet",
          amount: "79.99",
          frequency: "months",
          interval_count: 1,
          anchor_date: "2026-11-15",
          until_date: null,
          autopay: false,
          payment_url: "https://example.com/internet",
        },
      }),
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findAllByRole("listitem", { name: "Internet" })).toHaveLength(2);
  });

  it("shows every problem at once and sends nothing until they are fixed", async () => {
    const { writes } = setup();
    await screen.findByText("Rent");
    await userEvent.click(screen.getByRole("button", { name: "Add bill" }));
    const dialog = screen.getByRole("dialog", { name: "Add bill" });

    await userEvent.click(within(dialog).getByRole("button", { name: "Add bill" }));

    expect(within(dialog).getByText("Enter a name.")).toBeInTheDocument();
    expect(within(dialog).getByText("Enter an amount like 85 or 85.50.")).toBeInTheDocument();
    expect(within(dialog).getByText("Choose a date.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
    expect(within(dialog).getByLabelText("Name")).toHaveAccessibleDescription("Enter a name.");
    expect(writes()).toEqual([]);

    await userEvent.type(within(dialog).getByLabelText("Name"), "Water");

    expect(within(dialog).queryByText("Enter a name.")).not.toBeInTheDocument();
  });

  it("hides repeat settings for a one-time bill", async () => {
    setup();
    await screen.findByText("Rent");
    await userEvent.click(screen.getByRole("button", { name: "Add bill" }));
    const dialog = screen.getByRole("dialog", { name: "Add bill" });

    await userEvent.selectOptions(within(dialog).getByLabelText("Repeats"), "Doesn't repeat");

    expect(within(dialog).getByLabelText("Due date")).toBeInTheDocument();
    expect(within(dialog).queryByRole("group", { name: "Repeats every" })).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Last due date (optional)")).not.toBeInTheDocument();
  });

  it("offers the common schedules as one choice, with Custom last", async () => {
    setup();
    await screen.findByText("Rent");
    await userEvent.click(screen.getByRole("button", { name: "Add bill" }));
    const repeats = within(screen.getByRole("dialog", { name: "Add bill" })).getByLabelText("Repeats");

    expect(within(repeats).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Monthly",
      "Every 2 weeks",
      "Every 4 weeks",
      "Every 30 days",
      "Quarterly",
      "Yearly",
      "Weekly",
      "Doesn't repeat",
      "Custom…",
    ]);
    expect(repeats).toHaveValue("monthly");
  });

  it.each([
    ["Yearly", "months", 12],
    ["Every 4 weeks", "weeks", 4],
    ["Every 30 days", "days", 30],
    ["Quarterly", "months", 3],
  ])("sends %s as %s every %i", async (label, frequency, interval) => {
    const { writes } = setup();
    await screen.findByText("Rent");
    await userEvent.click(screen.getByRole("button", { name: "Add bill" }));
    const dialog = screen.getByRole("dialog", { name: "Add bill" });
    await userEvent.type(within(dialog).getByLabelText("Name"), "Thing");
    await userEvent.type(within(dialog).getByLabelText("Amount"), "10");
    setDate("First due date", "2026-12-08");

    await userEvent.selectOptions(within(dialog).getByLabelText("Repeats"), label);
    await userEvent.click(within(dialog).getByRole("button", { name: "Add bill" }));

    expect(writes()[0].body).toMatchObject({ frequency, interval_count: interval });
  });

  it("takes any other schedule through Custom", async () => {
    const { writes } = setup();
    await screen.findByText("Rent");
    await userEvent.click(screen.getByRole("button", { name: "Add bill" }));
    const dialog = screen.getByRole("dialog", { name: "Add bill" });
    await userEvent.type(within(dialog).getByLabelText("Name"), "Haircut");
    await userEvent.type(within(dialog).getByLabelText("Amount"), "40");
    setDate("First due date", "2026-12-01");

    await userEvent.selectOptions(within(dialog).getByLabelText("Repeats"), "Custom…");
    const custom = within(dialog).getByRole("group", { name: "Repeats every" });
    await userEvent.selectOptions(within(custom).getByLabelText("Unit"), "weeks");
    expect(within(dialog).getByLabelText("Repeats")).toHaveValue("custom");
    await userEvent.clear(within(custom).getByLabelText("Number"));
    await userEvent.type(within(custom).getByLabelText("Number"), "6");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add bill" }));

    expect(writes()[0].body).toMatchObject({ frequency: "weeks", interval_count: 6 });
  });

  it("keeps the form open and shows the server's reason when saving fails", async () => {
    setup({ failWrites: true });
    await screen.findByText("Rent");
    await userEvent.click(screen.getByRole("button", { name: "Add bill" }));
    const dialog = screen.getByRole("dialog", { name: "Add bill" });
    await userEvent.type(within(dialog).getByLabelText("Name"), "Water");
    await userEvent.type(within(dialog).getByLabelText("Amount"), "45");
    setDate("First due date", "2026-11-20");

    await userEvent.click(within(dialog).getByRole("button", { name: "Add bill" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Couldn't save: Database said no");
    expect(screen.getByRole("dialog", { name: "Add bill" })).toBeInTheDocument();
  });

  it("closes with Escape", async () => {
    setup();
    await screen.findByText("Rent");
    await userEvent.click(screen.getByRole("button", { name: "Add bill" }));

    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("editing a bill", () => {
  async function openEdit(name) {
    await screen.findByText(name);
    await userEvent.click(screen.getByRole("button", { name: `Edit ${name}` }));
    return screen.getByRole("dialog", { name: `Edit ${name}` });
  }

  it("starts from the saved values and sends only what changed", async () => {
    const { writes } = setup();
    const dialog = await openEdit("Rent");
    expect(within(dialog).getByLabelText("Amount")).toHaveValue("1450.00");

    await userEvent.clear(within(dialog).getByLabelText("Amount"));
    await userEvent.type(within(dialog).getByLabelText("Amount"), "1500");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(writes()).toEqual([
      expect.objectContaining({ method: "PATCH", path: "/bills/1", body: { amount: "1500" } }),
    ]);
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows a savings transfer's schedule as following payday instead of editable fields", async () => {
    const { writes } = setup({
      bills: [bill(1, "Savings: Emergency fund", { frequency: "weeks", interval_count: 1, savings_goal_id: 7 })],
    });
    const dialog = await openEdit("Savings: Emergency fund");

    expect(within(dialog).getByText(/Goes in every payday/)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Repeats")).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText("First due date")).not.toBeInTheDocument();
    await userEvent.clear(within(dialog).getByLabelText("Amount"));
    await userEvent.type(within(dialog).getByLabelText("Amount"), "125");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(writes()).toEqual([expect.objectContaining({ method: "PATCH", path: "/bills/1", body: { amount: "125" } })]);
  });

  it("says what a schedule change leaves alone", async () => {
    const { writes } = setup();
    const dialog = await openEdit("Medicine");

    setDate("First due date", "2026-10-12");

    expect(within(dialog).getByRole("status")).toHaveTextContent("Dates already paid or processing stay where they are");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(writes()[0].body).toEqual({ anchor_date: "2026-10-12" });
  });

  it("shows a 28-day bill as Every 4 weeks, and saving it unchanged sends nothing", async () => {
    const { writes } = setup();
    const dialog = await openEdit("Medicine");

    expect(within(dialog).getByLabelText("Repeats")).toHaveValue("every-4-weeks");
    await userEvent.selectOptions(within(dialog).getByLabelText("Repeats"), "Every 4 weeks");
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(writes()).toEqual([]);
  });

  it("opens an unusual schedule in Custom with its values", async () => {
    setup({
      bills: [bill(1, "Haircut", { frequency: "weeks", interval_count: 6, anchor_date: "2026-11-06" })],
    });
    const dialog = await openEdit("Haircut");

    expect(within(dialog).getByLabelText("Repeats")).toHaveValue("custom");
    const custom = within(dialog).getByRole("group", { name: "Repeats every" });
    expect(within(custom).getByLabelText("Number")).toHaveValue(6);
    expect(within(custom).getByLabelText("Unit")).toHaveValue("weeks");
  });

  it("changing the schedule through a preset explains and sends the new schedule", async () => {
    const { writes } = setup();
    const dialog = await openEdit("Rent");

    await userEvent.selectOptions(within(dialog).getByLabelText("Repeats"), "Quarterly");

    expect(within(dialog).getByRole("status")).toHaveTextContent("Dates already paid or processing stay where they are");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(writes()[0].body).toEqual({ interval_count: 3 });
  });

  it("closes without a request when nothing changed", async () => {
    const { writes } = setup();
    const dialog = await openEdit("Rent");

    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(writes()).toEqual([]);
  });
});

describe("autopay", () => {
  it("marks autopay bills in the list", async () => {
    setup();

    const row = await screen.findByRole("listitem", { name: "Internet" });
    expect(within(row).getByText("Autopay")).toBeInTheDocument();
    expect(within(screen.getByRole("listitem", { name: "Rent" })).queryByText("Autopay")).not.toBeInTheDocument();
  });

  it("adds a bill on autopay", async () => {
    const { writes } = setup();
    await userEvent.click(await screen.findByRole("button", { name: "Add bill" }));
    const dialog = screen.getByRole("dialog", { name: "Add bill" });

    await userEvent.type(within(dialog).getByLabelText("Name"), "Streaming");
    await userEvent.type(within(dialog).getByLabelText("Amount"), "22.99");
    fireEvent.change(within(dialog).getByLabelText("First due date"), { target: { value: "2026-12-05" } });
    const autopay = within(dialog).getByRole("checkbox", { name: "Autopay" });
    expect(autopay).toHaveAccessibleDescription(/never shows as overdue/);
    await userEvent.click(autopay);
    await userEvent.click(within(dialog).getByRole("button", { name: "Add bill" }));

    expect(writes()[0].body).toMatchObject({ name: "Streaming", autopay: true });
  });

  it("turns autopay off with just that change and no schedule warning", async () => {
    const { writes } = setup();
    await userEvent.click(await screen.findByRole("button", { name: "Edit Internet" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Internet" });

    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Autopay" }));

    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(writes()).toEqual([
      expect.objectContaining({ method: "PATCH", path: "/bills/4", body: { autopay: false } }),
    ]);
  });
});

describe("archiving and deleting", () => {
  it("archives a bill", async () => {
    const { writes } = setup();
    await screen.findByText("Rent");

    await userEvent.click(screen.getByRole("button", { name: "Archive Rent" }));

    expect(writes()[0]).toMatchObject({ method: "PATCH", path: "/bills/1", body: { is_active: false } });
    await waitFor(() => expect(screen.queryByText("Rent")).not.toBeInTheDocument());
  });

  it("asks before deleting, with Cancel focused, and does nothing on Cancel", async () => {
    const { writes } = setup();
    await screen.findByText("Rent");

    await userEvent.click(screen.getByRole("button", { name: "Delete Rent" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Rent?" });

    expect(within(dialog).getByText(/entire payment history/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it("deletes only after confirming", async () => {
    const { writes } = setup();
    await screen.findByText("Rent");
    await userEvent.click(screen.getByRole("button", { name: "Delete Rent" }));

    await userEvent.click(screen.getByRole("button", { name: "Delete permanently" }));

    expect(writes()).toEqual([expect.objectContaining({ method: "DELETE", path: "/bills/1" })]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText("Rent")).not.toBeInTheDocument());
  });

  it("offers archiving as the safer alternative", async () => {
    const { writes } = setup();
    await screen.findByText("Rent");
    await userEvent.click(screen.getByRole("button", { name: "Delete Rent" }));

    await userEvent.click(screen.getByRole("button", { name: "Archive instead" }));

    expect(writes()).toEqual([expect.objectContaining({ method: "PATCH", body: { is_active: false } })]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
