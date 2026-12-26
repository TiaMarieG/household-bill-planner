import { describe, expect, it } from "vitest";
import {
  balancePayload,
  currentWindowIndex,
  formatRange,
  formatShortDate,
  peoplePaidOn,
  relativeDay,
  validateBalance,
  rowsForWeeks,
  windowWord,
  windowsToFetch,
} from "./week.js";

const windows = [
  { start: "2026-11-20", end: "2026-11-26" },
  { start: "2026-11-27", end: "2026-12-03" },
  { start: "2026-12-04", end: "2026-12-10" },
];

describe("currentWindowIndex", () => {
  it.each([
    ["2026-11-20", 0],
    ["2026-11-26", 0],
    ["2026-11-27", 1],
    ["2026-12-10", 2],
    ["2026-12-11", -1],
    ["2026-11-01", 0],
  ])("finds the window for %s", (today, expected) => {
    expect(currentWindowIndex(windows, today)).toBe(expected);
  });

  it("returns -1 when there are no windows", () => {
    expect(currentWindowIndex([], "2026-11-26")).toBe(-1);
  });
});

describe("formatting", () => {
  it("formats ranges", () => {
    expect(formatRange("2026-11-27", "2026-12-03")).toBe("Fri, Nov 27 – Thu, Dec 3");
    expect(formatShortDate("2026-11-27")).toBe("Nov 27");
  });

  it.each([
    ["2026-11-26", "today"],
    ["2026-11-25", "yesterday"],
    ["2026-11-22", "4 days ago"],
    ["2026-11-19", "on Thu, Nov 19"],
  ])("describes %s relative to Nov 26 as %s", (iso, expected) => {
    expect(relativeDay(iso, "2026-11-26")).toBe(expected);
  });
});

describe("peoplePaidOn", () => {
  const earners = [
    { name: "Alex", is_active: true, anchor_payday: "2026-11-06", weeks_per_period: 1 },
    { name: "Sam", is_active: true, anchor_payday: "2026-11-06", weeks_per_period: 2 },
    { name: "Old job", is_active: false, anchor_payday: "2026-11-06", weeks_per_period: 1 },
  ];

  it.each([
    ["2026-11-20", ["Alex", "Sam"]],
    ["2026-11-27", ["Alex"]],
    ["2026-11-26", []],
  ])("on %s pays %j, skipping archived people", (iso, expected) => {
    expect(peoplePaidOn(earners, iso)).toEqual(expected);
  });
});

describe("validateBalance", () => {
  const base = { amount: "1840.27", asOfDate: "2026-11-26", includesPay: null, paidPeople: [] };

  it.each(["1840.27", "$1,840.27", "-42.17", "-$42.17", "0"])("accepts %s", (amount) => {
    expect(validateBalance({ ...base, amount }, "2026-11-26")).toEqual({});
  });

  it.each(["", "abc", "12.345", "--5"])("rejects amount %j", (amount) => {
    expect(Object.keys(validateBalance({ ...base, amount }, "2026-11-26"))).toEqual(["amount"]);
  });

  it("allows tomorrow for time-zone slack but not later", () => {
    expect(validateBalance({ ...base, asOfDate: "2026-11-27" }, "2026-11-26")).toEqual({});
    expect(Object.keys(validateBalance({ ...base, asOfDate: "2026-11-28" }, "2026-11-26"))).toEqual(["asOfDate"]);
  });

  it("requires the payday answer only on a payday", () => {
    expect(Object.keys(validateBalance({ ...base, paidPeople: ["Alex"] }, "2026-11-26"))).toEqual(["includesPay"]);
    expect(validateBalance({ ...base, paidPeople: ["Alex"], includesPay: false }, "2026-11-26")).toEqual({});
  });
});

describe("balancePayload", () => {
  it("cleans the amount and sends the payday answer only on paydays", () => {
    const payday = { amount: "-$1,042.17", asOfDate: "2026-11-27", includesPay: true, paidPeople: ["Alex"] };

    expect(balancePayload(payday)).toEqual({
      amount: "-1042.17",
      as_of_date: "2026-11-27",
      includes_same_day_pay: true,
    });
    expect(balancePayload({ amount: "10", asOfDate: "2026-11-26", includesPay: true, paidPeople: [] })).toMatchObject({
      includes_same_day_pay: null,
    });
  });
});

describe("windowWord", () => {
  it("calls one-week windows weeks and longer ones periods", () => {
    expect(windowWord([{ start: "2026-11-27", end: "2026-12-03" }])).toBe("week");
    expect(windowWord([{ start: "2026-12-03", end: "2026-12-16" }])).toBe("period");
    expect(windowWord([])).toBe("week");
  });
});

describe("how far Weeks ahead reaches", () => {
  it("asks for seven extra windows so an older balance still reaches the chosen range", () => {
    expect(windowsToFetch(6)).toBe(13);
    expect(windowsToFetch(8)).toBe(15);
  });

  it("covers the weeks with one row each, or half as many for two-week periods", () => {
    expect(rowsForWeeks([{ start: "2026-11-27", end: "2026-12-03" }], 8)).toBe(8);
    expect(rowsForWeeks([{ start: "2026-12-03", end: "2026-12-16" }], 8)).toBe(4);
    expect(rowsForWeeks([{ start: "2026-12-03", end: "2026-12-16" }], 13)).toBe(7);
  });
});
