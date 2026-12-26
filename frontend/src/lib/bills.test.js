import { describe, expect, it } from "vitest";
import {
  changedFields,
  changesSchedule,
  describeSchedule,
  emptyForm,
  formFromBill,
  matchingPreset,
  ordinal,
  toPayload,
  validateBill,
} from "./bills.js";

const bill = (overrides = {}) => ({
  id: 1,
  name: "Rent",
  amount: "1450.00",
  frequency: "months",
  interval_count: 1,
  anchor_date: "2026-08-01",
  until_date: null,
  is_active: true,
  autopay: false,
  next_due_date: "2026-12-01",
  ...overrides,
});

describe("ordinal", () => {
  it.each([
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [4, "4th"],
    [11, "11th"],
    [12, "12th"],
    [13, "13th"],
    [21, "21st"],
    [22, "22nd"],
    [31, "31st"],
  ])("%i is %s", (n, expected) => {
    expect(ordinal(n)).toBe(expected);
  });
});

describe("describeSchedule", () => {
  it.each([
    [{}, "Monthly on the 1st"],
    [{ anchor_date: "2026-08-31" }, "Monthly on the 31st (or last day)"],
    [{ interval_count: 3, anchor_date: "2026-08-20" }, "Quarterly on the 20th"],
    [{ interval_count: 6 }, "Every 6 months on the 1st"],
    [{ interval_count: 12, anchor_date: "2026-12-08" }, "Yearly on Dec 8"],
    [{ frequency: "weeks", anchor_date: "2026-11-06" }, "Weekly on Fridays"],
    [{ frequency: "weeks", interval_count: 2, anchor_date: "2026-11-06" }, "Every 2 weeks on Fridays"],
    [{ frequency: "days", interval_count: 28 }, "Every 4 weeks on Saturdays"],
    [{ frequency: "days", interval_count: 30 }, "Every 30 days"],
    [{ frequency: "days", interval_count: 7 }, "Weekly on Saturdays"],
    [{ frequency: "days", interval_count: 1 }, "Daily"],
    [{ frequency: "once", anchor_date: "2026-12-08" }, "One time on Dec 8, 2026"],
    [{ until_date: "2027-06-01" }, "Monthly on the 1st until Jun 1, 2027"],
  ])("describes %j as %s", (overrides, expected) => {
    expect(describeSchedule(bill(overrides))).toBe(expected);
  });
});

describe("validateBill", () => {
  const valid = { ...emptyForm(), name: "Rent", amount: "1450", anchor_date: "2026-11-01" };

  it("accepts a valid bill", () => {
    expect(validateBill(valid)).toEqual({});
  });

  it.each(["", "example.com", "http://example.com/pay?id=1", " https://example.com "])(
    "accepts %j as a payment site",
    (payment_url) => {
      expect(validateBill({ ...valid, payment_url })).toEqual({});
    }
  );

  it.each([
    "javascript:alert(1)",
    "mailto:pay@example.com",
    "two words",
    "https://user:secret@example.com",
    `https://example.com/${"a".repeat(500)}`,
  ])("rejects %j as a payment site", (payment_url) => {
    expect(validateBill({ ...valid, payment_url })).toHaveProperty("payment_url");
  });

  it.each([
    [{ name: "   " }, "name"],
    [{ name: "x".repeat(101) }, "name"],
    [{ amount: "" }, "amount"],
    [{ amount: "0" }, "amount"],
    [{ amount: "12.345" }, "amount"],
    [{ amount: "-5" }, "amount"],
    [{ amount: "abc" }, "amount"],
    [{ interval_count: "0" }, "interval_count"],
    [{ interval_count: "1.5" }, "interval_count"],
    [{ interval_count: "367" }, "interval_count"],
    [{ anchor_date: "" }, "anchor_date"],
    [{ until_date: "2026-10-01" }, "until_date"],
  ])("rejects %j", (overrides, field) => {
    expect(Object.keys(validateBill({ ...valid, ...overrides }))).toEqual([field]);
  });

  it("accepts a leading dollar sign and thousands commas", () => {
    expect(validateBill({ ...valid, amount: "$85.50" })).toEqual({});
    expect(validateBill({ ...valid, amount: "1,450.00" })).toEqual({});
    expect(toPayload({ ...valid, amount: "$1,450" }).amount).toBe("1450");
  });

  it("rejects a misplaced comma", () => {
    expect(Object.keys(validateBill({ ...valid, amount: "14,50" }))).toEqual(["amount"]);
  });

  it("ignores interval and end date for one-time bills", () => {
    expect(validateBill({ ...valid, frequency: "once", interval_count: "0", until_date: "2020-01-01" })).toEqual({});
  });
});

describe("toPayload", () => {
  it("trims, strips $, and converts the interval", () => {
    const form = {
      name: " Rent ",
      amount: "$1450",
      frequency: "months",
      interval_count: "1",
      anchor_date: "2026-11-01",
      until_date: "",
      autopay: false,
      payment_url: " example.com/pay ",
    };

    expect(toPayload(form)).toEqual({
      name: "Rent",
      amount: "1450",
      frequency: "months",
      interval_count: 1,
      anchor_date: "2026-11-01",
      until_date: null,
      autopay: false,
      payment_url: "https://example.com/pay",
    });
  });

  it("drops interval and end date for one-time bills", () => {
    const form = { ...formFromBill(bill({ until_date: "2027-01-01" })), frequency: "once", interval_count: "5" };

    expect(toPayload(form)).toMatchObject({ interval_count: 1, until_date: null });
  });
});

describe("autopay in the form", () => {
  it("starts off for a new bill and is sent as-is", () => {
    expect(emptyForm().autopay).toBe(false);
    expect(toPayload({ ...formFromBill(bill()), autopay: true }).autopay).toBe(true);
  });

  it("is a change, but not a schedule change", () => {
    const changes = changedFields(bill(), { ...formFromBill(bill()), autopay: true });

    expect(changes).toEqual({ autopay: true });
    expect(changesSchedule(changes)).toBe(false);
  });
});

describe("changedFields", () => {
  it("is empty when nothing changed, even if the amount is retyped as 1450", () => {
    expect(changedFields(bill(), { ...formFromBill(bill()), amount: "1450" })).toEqual({});
  });

  it("lists only the fields that changed", () => {
    const changes = changedFields(bill(), { ...formFromBill(bill()), name: "Rent (new lease)", amount: "1500" });

    expect(changes).toEqual({ name: "Rent (new lease)", amount: "1500" });
    expect(changesSchedule(changes)).toBe(false);
  });

  it("flags schedule changes", () => {
    const changes = changedFields(bill(), { ...formFromBill(bill()), anchor_date: "2026-08-05" });

    expect(changes).toEqual({ anchor_date: "2026-08-05" });
    expect(changesSchedule(changes)).toBe(true);
  });

  it("sends null to clear an end date", () => {
    expect(changedFields(bill({ until_date: "2027-01-01" }), { ...formFromBill(bill()), until_date: "" })).toEqual({
      until_date: null,
    });
  });
});

describe("matchingPreset", () => {
  it.each([
    ["months", 1, "monthly"],
    ["weeks", 2, "every-2-weeks"],
    ["weeks", 4, "every-4-weeks"],
    ["days", 28, "every-4-weeks"],
    ["days", 14, "every-2-weeks"],
    ["days", 7, "weekly"],
    ["days", 30, "every-30-days"],
    ["months", 3, "quarterly"],
    ["months", 12, "yearly"],
    ["once", 1, "once"],
    ["once", 5, "once"],
    ["months", "12", "yearly"],
  ])("%s every %s is %s", (frequency, interval, expected) => {
    expect(matchingPreset(frequency, interval).id).toBe(expected);
  });

  it.each([
    ["months", 6],
    ["weeks", 6],
    ["days", 45],
    ["days", 1],
  ])("%s every %i is custom", (frequency, interval) => {
    expect(matchingPreset(frequency, interval)).toBeNull();
  });
});
