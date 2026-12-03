import { formatMoney, parseISODate } from "./format.js";
import { normalizeMoneyInput } from "./money.js";

const AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;
const APR_PATTERN = /^\d{1,3}(\.\d{1,2})?$/;

export const ORDERS = [
  { id: "fees_then_balance", label: "Fees first, then smallest balance", short: "smallest balance" },
  { id: "fees_then_apr", label: "Fees first, then highest APR", short: "highest APR" },
];
export const DEFAULT_ORDER = "fees_then_balance";

export const MONTHS = Array.from({ length: 12 }, (_, index) =>
  new Date(2000, index, 1).toLocaleDateString("en-US", { month: "long" })
);

/** "August 2030" for a payoff month. */
export function formatMonthYear(iso) {
  return parseISODate(iso).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

/** "Card" or "Loan". */
export function kindLabel(kind) {
  return kind === "credit_card" ? "Card" : "Loan";
}

/** An empty add form: a credit card with a statement dated today. */
export function emptyDebtForm(todayIso) {
  return {
    name: "",
    kind: "credit_card",
    apr: "",
    balance: "",
    balanceAsOf: todayIso,
    annualFee: "",
    annualFeeMonth: "",
    creditLimit: "",
    originalBalance: "",
    billId: "",
    paymentsStart: "",
  };
}

/** The edit form for an existing debt; the balance is updated separately, from a statement. */
export function formFromDebt(debt) {
  return {
    name: debt.name,
    kind: debt.kind,
    apr: String(Number(debt.apr)),
    balance: "",
    balanceAsOf: "",
    annualFee: debt.annual_fee ?? "",
    annualFeeMonth: debt.annual_fee_month ? String(debt.annual_fee_month) : "",
    creditLimit: debt.credit_limit ?? "",
    originalBalance: debt.original_balance ?? "",
    billId: debt.bill_id ? String(debt.bill_id) : "",
    paymentsStart: debt.payments_start ?? "",
  };
}

/** Problems with a debt form, keyed by field; isNew also checks the starting balance and its date. */
export function validateDebt(form, { isNew, todayIso }) {
  const errors = {};
  const card = form.kind === "credit_card";
  if (!form.name.trim()) errors.name = "Enter a name.";

  const apr = form.apr.trim().replace(/%$/, "");
  if (!APR_PATTERN.test(apr) || Number(apr) > 100) errors.apr = "Enter an APR from 0 to 100, like 24.99.";

  if (isNew) {
    if (!AMOUNT_PATTERN.test(normalizeMoneyInput(form.balance))) errors.balance = "Enter the balance, like 1,250.00.";
    if (!form.balanceAsOf) errors.balanceAsOf = "Enter the statement date.";
    else if (form.balanceAsOf > todayIso) errors.balanceAsOf = "The statement date can't be in the future.";
  }

  const positive = (value) => AMOUNT_PATTERN.test(normalizeMoneyInput(value)) && Number(normalizeMoneyInput(value)) > 0;
  if (card) {
    const hasFee = form.annualFee.trim() !== "";
    if (hasFee && !positive(form.annualFee)) errors.annualFee = "Enter the fee, like 95.00, or leave it blank.";
    if (hasFee && !form.annualFeeMonth) errors.annualFeeMonth = "Choose the month the fee posts.";
    if (!hasFee && form.annualFeeMonth) errors.annualFee = "Enter the fee for that month, or clear the month.";
    if (form.creditLimit.trim() !== "" && !positive(form.creditLimit)) {
      errors.creditLimit = "Enter the limit, like 5,000.00, or leave it blank.";
    }
  }
  if (form.originalBalance.trim() !== "" && !positive(form.originalBalance)) {
    errors.originalBalance = "Enter the starting amount, like 20,000.00, or leave it blank.";
  }
  return errors;
}

/** The API payload for a form; card-only fields are cleared for loans and blanks become null. */
export function debtPayload(form, { isNew }) {
  const card = form.kind === "credit_card";
  const money = (value) => (value.trim() === "" ? null : normalizeMoneyInput(value));
  const payload = {
    name: form.name.trim(),
    kind: form.kind,
    apr: form.apr.trim().replace(/%$/, ""),
    annual_fee: card ? money(form.annualFee) : null,
    annual_fee_month: card && form.annualFeeMonth ? Number(form.annualFeeMonth) : null,
    credit_limit: card ? money(form.creditLimit) : null,
    original_balance: money(form.originalBalance),
    bill_id: form.billId ? Number(form.billId) : null,
    payments_start: !card && form.paymentsStart ? form.paymentsStart : null,
  };
  if (isNew) {
    payload.balance = normalizeMoneyInput(form.balance);
    payload.balance_as_of = form.balanceAsOf;
  }
  return payload;
}

/** Why a debt sits where it does in the payoff order, given the order chosen and its place in it. */
export function payoffReason(debt, order) {
  if (!debt.in_repayment) return `Payments start in ${formatMonthYear(debt.payments_start)}, so it comes last for now.`;
  if (debt.annual_fee && debt.next_fee_on) {
    const fee = `${formatMoney(debt.annual_fee)} annual fee posts in ${MONTHS[debt.annual_fee_month - 1]}`;
    const needed = debt.payment_to_clear_before_fee;
    if (needed === null) return `${fee}.`;
    if (debt.monthly_payment !== null && Number(debt.monthly_payment) >= Number(needed)) {
      return `${fee}. Your payment clears it first.`;
    }
    return `${fee}. Paying ${formatMoney(needed)} a month clears it first.`;
  }
  return order === "fees_then_apr" ? `Next highest APR (${Number(debt.apr)}%).` : "Next smallest balance.";
}

/** Warnings worth acting on, most important first. */
export function debtWarnings(debt) {
  const warnings = [];
  if (debt.monthly_payment === null) {
    warnings.push("No bill is linked, so there's no payment to plan with. Edit it to choose the bill that pays it.");
  } else if (debt.in_repayment && !debt.payment_covers_interest) {
    warnings.push("The payment doesn't cover the interest, so the balance keeps growing.");
  }
  if (debt.statement_is_stale) warnings.push("The statement balance is over 45 days old. Update it from your latest statement.");
  return warnings;
}

/** Debts in a plan's order, with their place in it. */
export function inPlanOrder(debts, plan) {
  const byId = new Map(debts.map((debt) => [debt.id, debt]));
  return plan.debt_ids.map((id) => byId.get(id)).filter(Boolean);
}
