import { normalizeMoneyInput } from "./money.js";

const AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

/** An empty add form, with the balance dated today. */
export function emptyGoalForm(todayIso) {
  return { name: "", perPayday: "", balance: "", balanceAsOf: todayIso, targetAmount: "", targetDate: "" };
}

/** The edit form for an existing goal; its balance is updated separately. */
export function formFromGoal(goal) {
  return {
    name: goal.name,
    perPayday: goal.per_payday ?? "",
    balance: "",
    balanceAsOf: "",
    targetAmount: goal.target_amount ?? "",
    targetDate: goal.target_date ?? "",
  };
}

/** Problems with a goal form, keyed by field. hasTransfer is false when the goal's transfer bill is gone. */
export function validateGoal(form, { isNew, todayIso, hasTransfer = true }) {
  const errors = {};
  const money = (value) => AMOUNT_PATTERN.test(normalizeMoneyInput(value));
  const positive = (value) => money(value) && Number(normalizeMoneyInput(value)) > 0;
  if (!form.name.trim()) errors.name = "Enter a name.";
  if (hasTransfer && !positive(form.perPayday)) errors.perPayday = "Enter the amount, like 100.00.";
  if (isNew) {
    if (!money(form.balance)) errors.balance = "Enter what's in it now, like 1,250.00, or 0.";
    if (!form.balanceAsOf) errors.balanceAsOf = "Enter the date.";
    else if (form.balanceAsOf > todayIso) errors.balanceAsOf = "The date can't be in the future.";
  }
  if (form.targetAmount.trim() !== "" && !positive(form.targetAmount)) {
    errors.targetAmount = "Enter the target, like 5,000.00, or leave it blank.";
  }
  if (form.targetDate && form.targetAmount.trim() === "") errors.targetAmount = "Enter a target amount for that date.";
  if (form.targetDate && form.targetDate <= todayIso) errors.targetDate = "Choose a date after today.";
  return errors;
}

/** The API payload for a goal form; a blank target becomes null. */
export function goalPayload(form, { isNew, hasTransfer = true }) {
  const payload = {
    name: form.name.trim(),
    target_amount: form.targetAmount.trim() === "" ? null : normalizeMoneyInput(form.targetAmount),
    target_date: form.targetDate || null,
  };
  if (hasTransfer) payload.per_payday = normalizeMoneyInput(form.perPayday);
  if (isNew) {
    payload.balance = normalizeMoneyInput(form.balance);
    payload.balance_as_of = form.balanceAsOf;
  }
  return payload;
}
