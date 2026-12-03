import { describe, expect, it } from "vitest";
import { debtPayload, debtWarnings, emptyDebtForm, formFromDebt, formatMonthYear, payoffReason, validateDebt } from "./debts.js";

const TODAY = "2026-12-03";
const form = (overrides = {}) => ({ ...emptyDebtForm(TODAY), name: "Visa", apr: "24.99", balance: "1,250.00", ...overrides });
const status = (overrides = {}) => ({
  apr: "24.99",
  annual_fee: null,
  annual_fee_month: null,
  next_fee_on: null,
  payment_to_clear_before_fee: null,
  monthly_payment: "65.00",
  payment_covers_interest: true,
  in_repayment: true,
  payments_start: null,
  statement_is_stale: false,
  ...overrides,
});

describe("validateDebt", () => {
  it("accepts a complete new card", () => {
    expect(validateDebt(form(), { isNew: true, todayIso: TODAY })).toEqual({});
  });

  it("explains each problem at once", () => {
    const errors = validateDebt(form({ name: " ", apr: "101", balance: "abc", balanceAsOf: "2026-12-04" }), {
      isNew: true,
      todayIso: TODAY,
    });
    expect(Object.keys(errors).sort()).toEqual(["apr", "balance", "balanceAsOf", "name"]);
  });

  it("needs a fee and its month together", () => {
    expect(validateDebt(form({ annualFee: "95" }), { isNew: true, todayIso: TODAY })).toEqual({
      annualFeeMonth: "Choose the month the fee posts.",
    });
    expect(validateDebt(form({ annualFeeMonth: "3" }), { isNew: true, todayIso: TODAY }).annualFee).toBeDefined();
  });

  it("ignores card fields on a loan and the balance when editing", () => {
    expect(validateDebt(form({ kind: "loan", annualFee: "oops", balance: "" }), { isNew: false, todayIso: TODAY })).toEqual({});
  });

  it("accepts an APR typed with a percent sign", () => {
    expect(validateDebt(form({ apr: "19.5%" }), { isNew: true, todayIso: TODAY })).toEqual({});
  });
});

describe("debtPayload", () => {
  it("cleans money, clears blanks to null, and includes the statement for a new debt", () => {
    expect(debtPayload(form({ annualFee: "$95", annualFeeMonth: "3", creditLimit: "5,000", billId: "7" }), { isNew: true })).toEqual({
      name: "Visa",
      kind: "credit_card",
      apr: "24.99",
      annual_fee: "95",
      annual_fee_month: 3,
      credit_limit: "5000",
      original_balance: null,
      bill_id: 7,
      payments_start: null,
      balance: "1250.00",
      balance_as_of: TODAY,
    });
  });

  it("drops card fields from a loan and keeps its start date", () => {
    const payload = debtPayload(form({ kind: "loan", annualFee: "95", creditLimit: "100", paymentsStart: "2027-06-01" }), { isNew: false });
    expect(payload).toMatchObject({ annual_fee: null, annual_fee_month: null, credit_limit: null, payments_start: "2027-06-01" });
    expect(payload).not.toHaveProperty("balance");
  });

  it("round-trips an existing debt through the edit form", () => {
    const debt = { name: "Car", kind: "loan", apr: "4.90", annual_fee: null, annual_fee_month: null, credit_limit: null, original_balance: "24000.00", bill_id: 2, payments_start: null };
    expect(debtPayload(formFromDebt(debt), { isNew: false })).toMatchObject({ apr: "4.9", original_balance: "24000.00", bill_id: 2 });
  });
});

describe("payoffReason", () => {
  it("says what it takes to clear a fee card before its fee", () => {
    const debt = status({ annual_fee: "95.00", annual_fee_month: 3, next_fee_on: "2027-03-01", payment_to_clear_before_fee: "746.87" });
    expect(payoffReason(debt, "fees_then_balance")).toBe("$95.00 annual fee posts in March. Paying $746.87 a month clears it first.");
  });

  it("says when the payment already clears it in time", () => {
    const debt = status({ annual_fee: "95.00", annual_fee_month: 3, next_fee_on: "2027-03-01", payment_to_clear_before_fee: "40.00" });
    expect(payoffReason(debt, "fees_then_balance")).toBe("$95.00 annual fee posts in March. Your payment clears it first.");
  });

  it("names the rule for everything else, and the start month for loans not in repayment", () => {
    expect(payoffReason(status(), "fees_then_balance")).toBe("Next smallest balance.");
    expect(payoffReason(status(), "fees_then_apr")).toBe("Next highest APR (24.99%).");
    expect(payoffReason(status({ in_repayment: false, payments_start: "2027-06-01" }), "fees_then_apr")).toBe(
      "Payments start in June 2027, so it comes last for now."
    );
  });
});

describe("debtWarnings", () => {
  it("flags a missing bill, a payment below the interest, and an old statement", () => {
    expect(debtWarnings(status({ monthly_payment: null }))[0]).toMatch(/No bill is linked/);
    expect(debtWarnings(status({ payment_covers_interest: false }))[0]).toMatch(/doesn't cover the interest/);
    expect(debtWarnings(status({ statement_is_stale: true }))[0]).toMatch(/over 45 days old/);
    expect(debtWarnings(status())).toEqual([]);
  });

  it("doesn't warn about interest on a loan that isn't in repayment yet", () => {
    expect(debtWarnings(status({ in_repayment: false, payment_covers_interest: false }))).toEqual([]);
  });
});

describe("formatMonthYear", () => {
  it("names the month and year", () => {
    expect(formatMonthYear("2030-08-01")).toBe("August 2030");
  });
});
