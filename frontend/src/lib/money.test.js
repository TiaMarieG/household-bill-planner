import { describe, expect, it } from "vitest";
import { isMoney, normalizeMoneyInput, sumMoney, toCents } from "./money.js";

describe("isMoney", () => {
  it.each(["0", "85", "85.5", "85.50", "9999999999.99"])("accepts %s", (text) => {
    expect(isMoney(text)).toBe(true);
  });

  it.each(["", "-5", "1.234", "12,34", "abc", "10000000000"])("rejects %s", (text) => {
    expect(isMoney(text)).toBe(false);
  });

  it("accepts a negative amount only when allowed", () => {
    expect(isMoney("-42.10", { allowNegative: true })).toBe(true);
    expect(isMoney("-42.10")).toBe(false);
  });

  it("checks typed text once it is cleaned", () => {
    expect(isMoney(normalizeMoneyInput(" $1,450.00 "))).toBe(true);
  });
});

describe("cents", () => {
  it("adds amounts exactly", () => {
    expect(toCents("-42.5")).toBe(-4250);
    expect(sumMoney(["0.10", "0.20", "-1"])).toBe("-0.70");
  });
});
