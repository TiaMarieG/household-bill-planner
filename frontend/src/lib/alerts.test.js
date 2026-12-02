import { describe, expect, it } from "vitest";
import { alertPhrases, BASE_TITLE, hasAlerts, pageTitle, urgentCount } from "./alerts.js";

const bill = (amount) => ({ amount });
const alerts = ({ overdue = [], due_soon = [], pending = [], due_soon_days = 3 } = {}) => ({
  today: "2026-11-30",
  due_soon_days,
  overdue,
  due_soon,
  pending,
});

describe("urgentCount and hasAlerts", () => {
  it("counts overdue and due-soon bills as urgent, but not pending payments", () => {
    const data = alerts({ overdue: [bill("1.00")], due_soon: [bill("2.00"), bill("3.00")], pending: [bill("4.00")] });
    expect(urgentCount(data)).toBe(3);
    expect(hasAlerts(data)).toBe(true);
  });

  it("treats pending payments alone as something to show", () => {
    const data = alerts({ pending: [bill("4.00")] });
    expect(urgentCount(data)).toBe(0);
    expect(hasAlerts(data)).toBe(true);
  });

  it("reports nothing when every group is empty", () => {
    expect(hasAlerts(alerts())).toBe(false);
  });
});

describe("alertPhrases", () => {
  it("describes each non-empty group with its count and exact total, most urgent first", () => {
    const data = alerts({
      overdue: [bill("0.10"), bill("0.20")],
      due_soon: [bill("142.50")],
      pending: [bill("1450.00"), bill("79.99")],
    });
    expect(alertPhrases(data)).toEqual([
      "2 bills overdue ($0.30)",
      "1 bill due within 3 days ($142.50)",
      "2 payments not yet withdrawn ($1,529.99)",
    ]);
  });

  it("leaves out empty groups and uses singular words for one", () => {
    expect(alertPhrases(alerts({ pending: [bill("20.00")] }))).toEqual(["1 payment not yet withdrawn ($20.00)"]);
    expect(alertPhrases(alerts({ due_soon: [bill("5.00")], due_soon_days: 1 }))).toEqual([
      "1 bill due within 1 day ($5.00)",
    ]);
  });

  it("returns no phrases when there is nothing to report", () => {
    expect(alertPhrases(alerts())).toEqual([]);
  });
});

describe("pageTitle", () => {
  it("prefixes the tab title with the number of bills that still need paying", () => {
    expect(pageTitle(2)).toBe(`(2) ${BASE_TITLE}`);
  });

  it("uses the plain title when nothing is urgent", () => {
    expect(pageTitle(0)).toBe(BASE_TITLE);
  });
});
