import { describe, expect, it } from "vitest";
import { emptyGoalForm, formFromGoal, goalPayload, validateGoal } from "./savings.js";

const TODAY = "2026-12-03";
const form = (overrides = {}) => ({ ...emptyGoalForm(TODAY), name: "Emergency fund", perPayday: "$100", balance: "1,250", ...overrides });

describe("validateGoal", () => {
  it("accepts a complete new goal, with or without a target", () => {
    expect(validateGoal(form(), { isNew: true, todayIso: TODAY })).toEqual({});
    expect(validateGoal(form({ targetAmount: "5,000", targetDate: "2027-06-01" }), { isNew: true, todayIso: TODAY })).toEqual({});
  });

  it("accepts a starting balance of zero but not a zero transfer", () => {
    const errors = validateGoal(form({ balance: "0", perPayday: "0" }), { isNew: true, todayIso: TODAY });
    expect(Object.keys(errors)).toEqual(["perPayday"]);
  });

  it("needs a target amount for a target date, and a date after today", () => {
    const errors = validateGoal(form({ targetDate: TODAY }), { isNew: true, todayIso: TODAY });
    expect(errors).toEqual({ targetAmount: "Enter a target amount for that date.", targetDate: "Choose a date after today." });
  });

  it("skips the amount when the transfer bill is gone, and the balance when editing", () => {
    expect(validateGoal(form({ perPayday: "", balance: "" }), { isNew: false, todayIso: TODAY, hasTransfer: false })).toEqual({});
  });
});

describe("goalPayload", () => {
  it("cleans money and includes the starting balance for a new goal", () => {
    expect(goalPayload(form({ targetAmount: "5,000" }), { isNew: true })).toEqual({
      name: "Emergency fund",
      per_payday: "100",
      target_amount: "5000",
      target_date: null,
      balance: "1250",
      balance_as_of: TODAY,
    });
  });

  it("round-trips an existing goal, leaving out the amount when there's no transfer", () => {
    const goal = { name: "Vacation", per_payday: null, target_amount: "2000.00", target_date: "2027-08-01", bill_id: null };
    expect(goalPayload(formFromGoal(goal), { isNew: false, hasTransfer: false })).toEqual({
      name: "Vacation",
      target_amount: "2000.00",
      target_date: "2027-08-01",
    });
  });
});
