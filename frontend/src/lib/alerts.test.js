import { describe, expect, it } from "vitest";
import { alertPhrases, alertTone, BASE_TITLE, hasAlerts, leftTitle, pageTitle, urgentCount } from "./alerts.js";

const bill = (amount, autopay = false) => ({ amount, autopay });
const alerts = ({ overdue = [], left = [], pending = [], period_end = "2026-12-03", is_pay_period = true } = {}) => ({
  today: "2026-11-30",
  period_end,
  is_pay_period,
  overdue,
  left_this_period: left,
  pending,
});

describe("urgentCount and hasAlerts", () => {
  it("counts overdue bills and manual bills left this period, but not autopay or processing", () => {
    const data = alerts({
      overdue: [bill("1.00")],
      left: [bill("2.00"), bill("3.00"), bill("9.00", true)],
      pending: [bill("4.00")],
    });
    expect(urgentCount(data)).toBe(3);
    expect(hasAlerts(data)).toBe(true);
  });

  it("treats processing payments or scheduled autopay alone as something to show", () => {
    expect(hasAlerts(alerts({ pending: [bill("4.00")] }))).toBe(true);
    const autopayOnly = alerts({ left: [bill("9.00", true)] });
    expect(urgentCount(autopayOnly)).toBe(0);
    expect(hasAlerts(autopayOnly)).toBe(true);
  });

  it("reports nothing when every group is empty", () => {
    expect(hasAlerts(alerts())).toBe(false);
  });
});

describe("alertTone", () => {
  it("is red when anything is overdue, neutral for bills still to come, and purple for processing alone", () => {
    expect(alertTone(alerts({ overdue: [bill("1.00")], left: [bill("2.00")] }))).toBe("is-urgent");
    expect(alertTone(alerts({ left: [bill("2.00")], pending: [bill("4.00")] }))).toBe("is-upcoming");
    expect(alertTone(alerts({ pending: [bill("4.00")] }))).toBe("is-pending");
    expect(alertTone(alerts())).toBe("is-clear");
  });
});

describe("leftTitle", () => {
  it("names the last day of the pay period, or the fallback date when no payday is set", () => {
    expect(leftTitle(alerts())).toBe("Left this pay period (through Thu, Dec 3)");
    expect(leftTitle(alerts({ is_pay_period: false }))).toBe("Due by Thu, Dec 3");
  });
});

describe("alertPhrases", () => {
  it("describes each non-empty group with its count and exact total, most urgent first", () => {
    const data = alerts({
      overdue: [bill("0.10"), bill("0.20")],
      left: [bill("142.50")],
      pending: [bill("1450.00"), bill("79.99")],
    });
    expect(alertPhrases(data)).toEqual([
      "2 bills overdue ($0.30)",
      "1 bill left this pay period ($142.50)",
      "2 payments processing ($1,529.99)",
    ]);
  });

  it("leaves out empty groups, uses singular words for one, and names the date without a payday", () => {
    expect(alertPhrases(alerts({ pending: [bill("20.00")] }))).toEqual(["1 payment processing ($20.00)"]);
    expect(alertPhrases(alerts({ left: [bill("5.00"), bill("6.00")], is_pay_period: false }))).toEqual([
      "2 bills due by Thu, Dec 3 ($11.00)",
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
