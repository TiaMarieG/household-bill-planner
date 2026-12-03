import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import WeeksAhead from "./WeeksAhead.jsx";

const row = (start, end) => ({
  start,
  end,
  starting_balance: "1000.00",
  incoming: "2715.00",
  unpaid: "500.00",
  pending_withdrawal: "0.00",
  overdue: "0.00",
  remaining: "3215.00",
  paychecks: [],
  bills: [],
});

describe("WeeksAhead", () => {
  it("labels one-week rows as weeks", () => {
    render(<WeeksAhead windows={[row("2026-11-27", "2026-12-03")]} currentStart="2026-11-27" onSelect={vi.fn()} />);

    const table = screen.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: "Week" })).toBeInTheDocument();
    expect(within(table).getByText("This week")).toBeInTheDocument();
  });

  it("labels two-week rows as periods with their start date", () => {
    render(
      <WeeksAhead
        windows={[row("2026-12-03", "2026-12-16"), row("2026-12-17", "2026-12-30")]}
        currentStart="2026-12-03"
        onSelect={vi.fn()}
      />
    );

    const table = screen.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: "Starts" })).toBeInTheDocument();
    expect(within(table).getByText("This period")).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Total" })).toHaveAttribute("title", "Last period's Left plus Pay");
  });
});
