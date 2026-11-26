import { describe, expect, it } from "vitest";
import {
  changedEarnerFields,
  changesPaySchedule,
  describePay,
  describePayPeriod,
  describePayday,
  earnerPayload,
  earnerToForm,
  emptyEarnerForm,
  validateEarner,
  withholdingFromPaystub,
} from "./earners.js";

const apiEarner = (overrides = {}) => ({
  id: 1,
  name: "Alex",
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

describe("withholdingFromPaystub", () => {
  it.each([
    ["1000", "815.50", "18.45"],
    ["1000.00", "1000.00", null],
    ["1234.56", "1000.00", "19.00"],
    ["3", "2", "33.33"],
    ["3", "1", "66.67"],
    ["2000", "1999.99", "0.00"],
    ["2000", "1999.90", "0.01"],
  ])("gross %s, net %s -> %s%%", (gross, net, expected) => {
    expect(withholdingFromPaystub(gross, net)).toBe(expected);
  });

  it("accepts amounts copied with $ and commas", () => {
    expect(withholdingFromPaystub("$1,034.00", "849.98")).toBe("17.80");
  });

  it("rounds an exact half up", () => {
    expect(withholdingFromPaystub("200", "199.99")).toBe("0.01");
  });

  it.each([
    ["", "500"],
    ["1000", ""],
    ["1000", "1200"],
    ["0", "0"],
    ["abc", "5"],
    ["1000", "-5"],
    ["800", "0"],
  ])("returns null for gross %j and net %j", (gross, net) => {
    expect(withholdingFromPaystub(gross, net)).toBeNull();
  });
});

describe("descriptions", () => {
  it("describes the payday cycle", () => {
    expect(describePayday("2026-11-06", 1)).toBe("Paid weekly on Fridays");
    expect(describePayday("2026-11-06", 2)).toBe("Paid every 2 weeks on Fridays");
  });

  it.each([
    [1, 6, "Pay period Sunday–Saturday, paid 6 days after it ends"],
    [2, 6, "Pay period Sunday–Saturday, paid 6 days after it ends"],
    [1, 1, "Pay period Friday–Thursday, paid 1 day after it ends"],
    [1, 0, "Pay period Saturday–Friday, paid the day it ends"],
  ])("describes a %i-week period with a %i-day lag", (weeks, lag, expected) => {
    expect(describePayPeriod("2026-11-06", weeks, lag)).toBe(expected);
  });

  it("summarizes hourly and salary pay", () => {
    expect(describePay(apiEarner())).toBe("$23.50/hr · 40 hrs/week usually");
    expect(describePay(apiEarner({ pay_type: "salary", annual_salary: "60000.00" }))).toBe("$60,000.00/yr");
  });
});

describe("validateEarner", () => {
  const valid = {
    ...emptyEarnerForm(),
    name: "Alex",
    hourly_rate: "23.50",
    withholding_percent: "17.8",
    anchor_payday: "2026-11-06",
  };

  it("accepts valid hourly and salary people", () => {
    expect(validateEarner(valid)).toEqual({});
    expect(validateEarner({ ...valid, pay_type: "salary", hourly_rate: "", annual_salary: "60000" })).toEqual({});
  });

  it.each([
    [{ name: " " }, "name"],
    [{ name: "x".repeat(51) }, "name"],
    [{ hourly_rate: "0" }, "hourly_rate"],
    [{ hourly_rate: "23.555" }, "hourly_rate"],
    [{ withholding_percent: "100" }, "withholding_percent"],
    [{ withholding_percent: "" }, "withholding_percent"],
    [{ withholding_percent: "18.555" }, "withholding_percent"],
    [{ default_weekly_hours: "169" }, "default_weekly_hours"],
    [{ overtime_threshold_hours: "0" }, "overtime_threshold_hours"],
    [{ overtime_multiplier: "0.5" }, "overtime_multiplier"],
    [{ anchor_payday: "" }, "anchor_payday"],
    [{ days_from_period_end_to_payday: "32" }, "days_from_period_end_to_payday"],
    [{ days_from_period_end_to_payday: "1.5" }, "days_from_period_end_to_payday"],
  ])("rejects %j", (overrides, field) => {
    expect(Object.keys(validateEarner({ ...valid, ...overrides }))).toEqual([field]);
  });

  it("requires a salary for salaried people and ignores hourly-only fields", () => {
    const salaried = { ...valid, pay_type: "salary", default_weekly_hours: "", overtime_multiplier: "" };

    expect(Object.keys(validateEarner(salaried))).toEqual(["annual_salary"]);
  });
});

describe("earnerPayload", () => {
  it("builds the API body", () => {
    const form = {
      ...emptyEarnerForm(),
      name: " Alex ",
      hourly_rate: "23.50",
      withholding_percent: "17.8",
      anchor_payday: "2026-11-06",
    };

    expect(earnerPayload(form)).toEqual({
      name: "Alex",
      pay_type: "hourly",
      hourly_rate: "23.50",
      annual_salary: null,
      withholding_percent: "17.8",
      default_weekly_hours: "40",
      overtime_threshold_hours: "40",
      overtime_multiplier: "1.5",
      anchor_payday: "2026-11-06",
      weeks_per_period: 1,
      days_from_period_end_to_payday: 6,
    });
  });

  it("sends salaries typed with commas as plain numbers", () => {
    const form = { ...emptyEarnerForm(), pay_type: "salary", annual_salary: "$60,000" };

    const complete = { ...form, name: "Sam", withholding_percent: "20", anchor_payday: "2026-11-06" };

    expect(validateEarner(complete)).toEqual({});
    expect(earnerPayload(form).annual_salary).toBe("60000");
  });

  it("leaves out blank hourly-only settings for a salaried person", () => {
    const form = { ...emptyEarnerForm(), pay_type: "salary", default_weekly_hours: "", annual_salary: "60000" };
    const body = earnerPayload(form);

    expect(body).not.toHaveProperty("default_weekly_hours");
    expect(body.overtime_multiplier).toBe("1.5");
  });
});

describe("changedEarnerFields", () => {
  it("treats 40 and 40.00 as the same", () => {
    expect(changedEarnerFields(apiEarner(), earnerToForm(apiEarner()))).toEqual({});
  });

  it("lists only what changed", () => {
    const changes = changedEarnerFields(apiEarner(), { ...earnerToForm(apiEarner()), withholding_percent: "18.45" });

    expect(changes).toEqual({ withholding_percent: "18.45" });
    expect(changesPaySchedule(changes)).toBe(false);
  });

  it("flags pay schedule changes", () => {
    const changes = changedEarnerFields(apiEarner(), { ...earnerToForm(apiEarner()), anchor_payday: "2026-11-05" });

    expect(changesPaySchedule(changes)).toBe(true);
  });

  it("sends the pay type and new salary when switching to salary, keeping the hourly rate on file", () => {
    const form = { ...earnerToForm(apiEarner()), pay_type: "salary", annual_salary: "60000" };

    expect(changedEarnerFields(apiEarner(), form)).toEqual({ pay_type: "salary", annual_salary: "60000" });
  });
});
