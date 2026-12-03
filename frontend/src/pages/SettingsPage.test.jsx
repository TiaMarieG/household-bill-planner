import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockApi, renderApp } from "../test/render.jsx";

const earner = (id, name, overrides = {}) => ({
  id,
  name,
  pay_type: "hourly",
  hourly_rate: "23.50",
  annual_salary: null,
  withholding_percent: "17.80",
  default_weekly_hours: "40.00",
  overtime_threshold_hours: "40.00",
  overtime_multiplier: "1.50",
  anchor_payday: "2026-11-06",
  weeks_per_period: 1,
  days_from_period_end_to_payday: 6,
  is_active: true,
  ...overrides,
});

const FOLLOWING_ALEX = { budget_anchor_payday: "2026-11-06", budget_weeks_per_period: 1, follows_earner_id: 1 };
const EVERY_OTHER_THURSDAY = { anchor_payday: "2026-11-12", weeks_per_period: 2 };
const EMERGENCY_FUND = { id: 7, name: "Emergency fund", per_payday: "100.00", per_month: "433.33" };

function setup({ settings = FOLLOWING_ALEX, earners, goals = [], path, routes: extra = {} } = {}) {
  const state = {
    settings,
    earners: earners ?? [earner(1, "Alex"), earner(2, "Sam", { pay_type: "salary", annual_salary: "52000.00" })],
    nextId: 10,
  };
  const routes = {
    "/health": { body: { status: "ok" } },
    "GET /settings": () =>
      state.settings ? { body: state.settings } : { status: 404, body: { detail: "Not set up" } },
    "PUT /settings": ({ body }) => {
      state.settings = body;
      return { body };
    },
    "GET /earners": ({ query }) => ({
      body: state.earners.filter((e) => query.include_inactive === "true" || e.is_active),
    }),
    "POST /earners": ({ body }) => {
      const created = earner(state.nextId++, body.name, body);
      state.earners.push(created);
      return { status: 201, body: created };
    },
    "GET /occurrences": { body: [] },
    "GET /bills": { body: [] },
    "GET /savings": { body: { goals, archived: [], total_saved: "0.00", per_payday: "0.00", per_month: "0.00" } },
  };
  for (const id of [1, 2]) {
    routes[`PATCH /earners/${id}`] = ({ body }) => {
      state.earners = state.earners.map((e) => (e.id === id ? { ...e, ...body } : e));
      return { body: state.earners.find((e) => e.id === id) };
    };
    routes[`DELETE /earners/${id}`] = () => {
      state.earners = state.earners.filter((e) => e.id !== id);
      return { status: 204 };
    };
  }
  const calls = mockApi({ ...routes, ...extra });
  renderApp(path ?? "/settings");
  return { state, calls, writes: () => calls.filter((call) => call.method !== "GET") };
}

const setDate = (field, value) => fireEvent.change(field, { target: { value } });

describe("weeks start on", () => {
  const card = () => screen.findByRole("region", { name: "Weeks start on" });
  const chooser = () => screen.findByRole("form", { name: "Weeks start on" });
  const differentPaydays = () => [earner(1, "Alex"), earner(2, "Sam", EVERY_OTHER_THURSDAY)];

  it("is one line when everyone is paid on the same days", async () => {
    setup();

    const region = await card();

    expect(region).toHaveTextContent("Payday, every Friday. Matches Alex and Sam.");
    expect(region).toHaveTextContent("Weeks run Friday to Thursday.");
  });

  it("opens the choices from Change and closes them again with Cancel", async () => {
    setup();

    await userEvent.click(within(await card()).getByRole("button", { name: "Change" }));
    const form = await chooser();
    expect(within(form).getByRole("radio", { name: /Alex's payday/ })).toBeChecked();
    await userEvent.click(within(form).getByRole("button", { name: "Cancel" }));

    expect(await card()).toHaveTextContent("Matches Alex and Sam.");
  });

  it("recommends the person paid most often when paydays differ", async () => {
    setup({ settings: null, earners: differentPaydays() });

    const form = await chooser();

    expect(within(form).getByRole("radio", { name: /Alex's payday/ })).toBeChecked();
    expect(within(form).getByText(/Every other Thursday · two-week rows run Thursday to Wednesday/)).toBeInTheDocument();
    expect(
      within(form).getByText(/Recommended: Alex's payday, because it checks your balance every week/)
    ).toBeInTheDocument();
  });

  it("follows the chosen person", async () => {
    const { writes } = setup({ earners: differentPaydays() });
    const form = await chooser();
    expect(within(form).getByRole("button", { name: "Save" })).toBeDisabled();

    await userEvent.click(within(form).getByRole("radio", { name: /Sam's payday/ }));
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));

    expect(writes()).toEqual([
      expect.objectContaining({ method: "PUT", path: "/settings", query: {}, body: { follows_earner_id: 2 } }),
    ]);
  });

  it("saves another day of your own", async () => {
    const { writes } = setup({ earners: differentPaydays() });
    const form = await chooser();

    await userEvent.click(within(form).getByRole("radio", { name: /Another day/ }));
    setDate(within(form).getByLabelText("One payday"), "2026-11-13");
    await userEvent.selectOptions(within(form).getByLabelText("Comes"), "2");
    expect(within(form).getByText("Two-week rows run Friday to Thursday.")).toBeInTheDocument();
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));

    expect(writes()).toEqual([
      expect.objectContaining({ body: { budget_anchor_payday: "2026-11-13", budget_weeks_per_period: 2 } }),
    ]);
  });

  it("asks for a person first when there is no one yet", async () => {
    setup({ settings: null, earners: [earner(1, "Alex", { is_active: false })] });

    expect(await screen.findByText("Add a person above. The weeks start on their payday.")).toBeInTheDocument();
  });

  it("needs a date for another day", async () => {
    const { writes } = setup({ settings: null, earners: differentPaydays() });
    const form = await chooser();

    await userEvent.click(within(form).getByRole("radio", { name: /Another day/ }));
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));

    expect(within(form).getByText("Choose a payday.")).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it("offers to keep savings about the same each month when paydays change spacing", async () => {
    const { writes } = setup({ earners: differentPaydays(), goals: [EMERGENCY_FUND] });
    const form = await chooser();
    expect(within(form).queryByText(/Savings transfers will come/)).not.toBeInTheDocument();

    await userEvent.click(within(form).getByRole("radio", { name: /Sam's payday/ }));
    const savings = within(form).getByRole("group", { name: "Savings transfers will come every 2 weeks instead of every week" });
    expect(within(savings).getByRole("radio", { name: /Keep about the same each month/ })).toBeChecked();
    expect(within(savings).getByText("Emergency fund: $200.00 each")).toBeInTheDocument();
    expect(within(savings).getByText("Emergency fund: about $216.67 a month instead of $433.33")).toBeInTheDocument();
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));

    expect(writes()).toEqual([
      expect.objectContaining({ path: "/settings", query: { savings_amounts: "per_month" }, body: { follows_earner_id: 2 } }),
    ]);
  });

  it("can keep each transfer's amount instead", async () => {
    const { writes } = setup({ earners: differentPaydays(), goals: [EMERGENCY_FUND] });
    const form = await chooser();

    await userEvent.click(within(form).getByRole("radio", { name: /Sam's payday/ }));
    await userEvent.click(within(form).getByRole("radio", { name: /Keep each transfer's amount/ }));
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));

    expect(writes()).toEqual([expect.objectContaining({ query: {} })]);
  });

  it("asks the same when the person the weeks follow changes how often they're paid", async () => {
    const { writes } = setup({ goals: [EMERGENCY_FUND] });

    await userEvent.click(await screen.findByRole("button", { name: "Edit Alex" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Alex" });
    await userEvent.selectOptions(within(dialog).getByLabelText("Paid"), "2");
    expect(within(dialog).getByRole("radio", { name: /Keep about the same each month/ })).toBeChecked();
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(writes()).toEqual([
      expect.objectContaining({
        method: "PATCH",
        path: "/earners/1",
        query: { savings_amounts: "per_month" },
        body: { weeks_per_period: 2 },
      }),
    ]);
  });

  it("does not ask when the person changing isn't the one the weeks follow", async () => {
    setup({ goals: [EMERGENCY_FUND] });

    await userEvent.click(await screen.findByRole("button", { name: "Edit Sam" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Sam" });
    await userEvent.selectOptions(within(dialog).getByLabelText("Paid"), "2");

    expect(within(dialog).queryByText(/Savings transfers will come/)).not.toBeInTheDocument();
  });
});

describe("people", () => {
  it("lists each person's pay and schedule in plain words", async () => {
    setup();

    const alex = (await screen.findByRole("heading", { name: "Alex" })).closest("li");

    expect(within(alex).getByText("$23.50/hr · 40 hrs/week usually · 17.8% withheld")).toBeInTheDocument();
    expect(
      within(alex).getByText("Paid weekly on Fridays. Pay period Sunday–Saturday, paid 6 days after it ends.")
    ).toBeInTheDocument();
    expect(screen.getByText("$52,000.00/yr · 17.8% withheld")).toBeInTheDocument();
  });

  it("adds an hourly person with the full payload", async () => {
    const { writes } = setup({ earners: [] });
    expect(await screen.findByText(/Add each person who brings in pay/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Add person" }));
    const dialog = screen.getByRole("dialog", { name: "Add person" });
    expect(within(dialog).getByLabelText("Name")).toHaveFocus();
    await userEvent.type(within(dialog).getByLabelText("Name"), "Alex");
    await userEvent.type(within(dialog).getByLabelText("Hourly rate"), "23.50");
    await userEvent.type(within(dialog).getByLabelText("Withheld from pay (%)"), "17.8");
    setDate(within(dialog).getByLabelText("One of their paydays"), "2026-11-06");
    expect(
      within(dialog).getByText("Paid weekly on Fridays. Pay period Sunday–Saturday, paid 6 days after it ends.")
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Add person" }));

    expect(writes()[0]).toMatchObject({
      method: "POST",
      body: {
        name: "Alex",
        pay_type: "hourly",
        hourly_rate: "23.50",
        annual_salary: null,
        withholding_percent: "17.8",
        default_weekly_hours: "40",
        anchor_payday: "2026-11-06",
        weeks_per_period: 1,
        days_from_period_end_to_payday: 6,
      },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByRole("heading", { name: "Alex" })).toBeInTheDocument();
  });

  it("asks for a salary instead of an hourly rate and hides hours", async () => {
    setup();
    await userEvent.click(await screen.findByRole("button", { name: "Add person" }));
    const dialog = screen.getByRole("dialog", { name: "Add person" });

    await userEvent.click(within(dialog).getByRole("radio", { name: "Salary" }));

    expect(within(dialog).getByLabelText("Yearly salary")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Hourly rate")).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Usual hours per week")).not.toBeInTheDocument();
  });

  it("fills withholding from a paystub", async () => {
    setup();
    await userEvent.click(await screen.findByRole("button", { name: "Add person" }));
    const dialog = screen.getByRole("dialog", { name: "Add person" });

    await userEvent.click(within(dialog).getByText("Work it out from a paystub"));
    await userEvent.type(within(dialog).getByLabelText("Gross pay"), "1000");
    await userEvent.type(within(dialog).getByLabelText("Net (take-home) pay"), "815.50");
    expect(within(dialog).getByRole("status")).toHaveTextContent("18.45% withheld");
    await userEvent.click(within(dialog).getByRole("button", { name: "Use 18.45%" }));

    expect(within(dialog).getByLabelText("Withheld from pay (%)")).toHaveValue("18.45");
  });

  it("explains an impossible paystub", async () => {
    setup();
    await userEvent.click(await screen.findByRole("button", { name: "Add person" }));
    const dialog = screen.getByRole("dialog", { name: "Add person" });

    await userEvent.click(within(dialog).getByText("Work it out from a paystub"));
    await userEvent.type(within(dialog).getByLabelText("Gross pay"), "800");
    await userEvent.type(within(dialog).getByLabelText("Net (take-home) pay"), "900");

    expect(within(dialog).getByText(/Net pay must be less than gross pay/)).toBeInTheDocument();
  });

  it("sends only what changed, and warns before a pay schedule change", async () => {
    const { writes } = setup();
    await userEvent.click(await screen.findByRole("button", { name: "Edit Alex" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Alex" });
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();

    setDate(within(dialog).getByLabelText("One of their paydays"), "2026-11-05");

    expect(within(dialog).getByRole("status")).toHaveTextContent("removes saved hours");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(writes()).toEqual([
      expect.objectContaining({ method: "PATCH", path: "/earners/1", body: { anchor_payday: "2026-11-05" } }),
    ]);
  });

  it("switches someone to salary without losing their hourly rate", async () => {
    const { writes } = setup();
    await userEvent.click(await screen.findByRole("button", { name: "Edit Alex" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Alex" });

    await userEvent.click(within(dialog).getByRole("radio", { name: "Salary" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(within(dialog).getByText("Enter a yearly salary like 60000.")).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("Yearly salary"), "60000");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(writes()).toEqual([
      expect.objectContaining({ method: "PATCH", body: { pay_type: "salary", annual_salary: "60000" } }),
    ]);
  });

  it("archives and restores", async () => {
    const { writes } = setup();

    await userEvent.click(await screen.findByRole("button", { name: "Archive Sam" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Sam" })).not.toBeInTheDocument());
    await userEvent.click(screen.getByLabelText("Show archived people"));
    await userEvent.click(await screen.findByRole("button", { name: "Restore Sam" }));

    expect(writes().map((call) => call.body)).toEqual([{ is_active: false }, { is_active: true }]);
  });

  it("asks before deleting and explains that hours go too", async () => {
    const { writes } = setup();
    await userEvent.click(await screen.findByRole("button", { name: "Delete Alex" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Alex?" });

    expect(within(dialog).getByText(/every week of hours recorded/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete permanently" }));

    expect(writes()).toEqual([expect.objectContaining({ method: "DELETE", path: "/earners/1" })]);
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Alex" })).not.toBeInTheDocument());
  });
});

describe("setup banner", () => {
  it("points to Settings from other pages until setup is done", async () => {
    setup({ settings: null, earners: [], path: "/bills" });

    const banner = await screen.findByText(/Finish setting up: add each person's pay/);
    expect(within(banner).getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
  });

  it("asks for the day the weeks start on when there are people but no weeks yet", async () => {
    setup({ settings: null, path: "/bills" });

    expect(await screen.findByText(/Finish setting up: choose the day your weeks start on in/)).toBeInTheDocument();
  });

  it("is hidden once setup is complete", async () => {
    setup({ path: "/bills" });
    await screen.findByText(/No bills yet/);

    expect(screen.queryByText(/Finish setting up/)).not.toBeInTheDocument();
  });

  it("does not repeat itself on the Settings page", async () => {
    setup({ settings: null, earners: [] });
    await screen.findByRole("region", { name: "Weeks start on" });

    expect(screen.queryByText(/Finish setting up/)).not.toBeInTheDocument();
  });
});

describe("account", () => {
  const account = () => screen.findByRole("region", { name: "Your account" });

  it("shows who is signed in", async () => {
    setup();

    expect(await account()).toHaveTextContent("Signed in as Alex (alex@example.com).");
  });

  it("signs out and shows the sign-in page", async () => {
    const calls = mockApi({
      "/health": { body: { status: "ok" } },
      "GET /settings": { body: { budget_anchor_payday: "2026-11-06", budget_weeks_per_period: 1 } },
      "GET /earners": { body: [] },
      "POST /auth/logout": { status: 204 },
    });
    renderApp("/settings");

    await userEvent.click(within(await account()).getByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
    expect(calls.some((call) => call.method === "POST" && call.path === "/auth/logout")).toBe(true);
  });

  it("checks a new password before sending it", async () => {
    const { calls } = setup();
    const card = await account();

    await userEvent.type(within(card).getByLabelText("New password"), "too short");
    await userEvent.type(within(card).getByLabelText("New password again"), "different");
    await userEvent.click(within(card).getByRole("button", { name: "Change password" }));

    expect(within(card).getByText("Enter your current password.")).toBeInTheDocument();
    expect(within(card).getByText("Use at least 12 characters.")).toBeInTheDocument();
    expect(within(card).getByText("This doesn't match the new password.")).toBeInTheDocument();
    expect(calls.some((call) => call.path === "/auth/password")).toBe(false);
  });

  it("changes the password and clears the form", async () => {
    const { calls } = setup({ routes: { "PUT /auth/password": { status: 204 } } });
    const card = await account();

    await userEvent.type(within(card).getByLabelText("Current password"), "correct horse battery");
    await userEvent.type(within(card).getByLabelText("New password"), "a brand new passphrase");
    await userEvent.type(within(card).getByLabelText("New password again"), "a brand new passphrase");
    await userEvent.click(within(card).getByRole("button", { name: "Change password" }));

    expect(await within(card).findByRole("status")).toHaveTextContent("Other browsers were signed out.");
    expect(calls.find((call) => call.path === "/auth/password").body).toEqual({
      current_password: "correct horse battery",
      new_password: "a brand new passphrase",
    });
    expect(within(card).getByLabelText("Current password")).toHaveValue("");
  });

  it("shows the server's reason when the current password is wrong", async () => {
    setup({
      routes: { "PUT /auth/password": { status: 422, body: { detail: "Current password is incorrect." } } },
    });
    const card = await account();

    await userEvent.type(within(card).getByLabelText("Current password"), "not my password");
    await userEvent.type(within(card).getByLabelText("New password"), "a brand new passphrase");
    await userEvent.type(within(card).getByLabelText("New password again"), "a brand new passphrase");
    await userEvent.click(within(card).getByRole("button", { name: "Change password" }));

    expect(await within(card).findByRole("alert")).toHaveTextContent("Current password is incorrect.");
  });
});
