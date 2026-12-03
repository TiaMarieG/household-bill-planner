import { useEffect, useState } from "react";
import {
  useAddDebtBalance,
  useAddDebtPayment,
  useBills,
  useCreateDebt,
  useDebtOverview,
  useDeleteDebt,
  useSummary,
  useUpdateDebt,
} from "../api/hooks.js";
import ConfirmDialog from "../components/ConfirmDialog.jsx";
import Modal from "../components/Modal.jsx";
import AmountDateForm from "../components/debts/AmountDateForm.jsx";
import DebtCard from "../components/debts/DebtCard.jsx";
import DebtForm from "../components/debts/DebtForm.jsx";
import PayoffPlans from "../components/debts/PayoffPlans.jsx";
import { DEFAULT_ORDER, ORDERS, inPlanOrder, kindLabel, payoffReason } from "../lib/debts.js";
import { formatDate, formatMoney, toISODate } from "../lib/format.js";
import { normalizeMoneyInput } from "../lib/money.js";
import { suggestExtra } from "../lib/suggest.js";
import { WINDOWS_FETCHED } from "../lib/week.js";
import "./DebtsPage.css";

const ORDER_KEY = "debts.order";
const EXTRA_KEY = "debts.extra";
const EXTRA_PATTERN = /^\d{1,7}(\.\d{1,2})?$/;

/** A saved choice for this browser, or the fallback when there is none or storage is unavailable. */
function readPreference(key, fallback, valid) {
  try {
    const value = window.localStorage.getItem(key);
    return value !== null && valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

/** Remember a choice for this browser; storage can be unavailable, which is fine. */
function savePreference(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    return;
  }
}

/** The extra amount to send: the typed value once it reads as money, otherwise the last good one. */
function useSettledExtra(typed) {
  const cleaned = normalizeMoneyInput(typed);
  const valid = cleaned === "" || EXTRA_PATTERN.test(cleaned);
  const [settled, setSettled] = useState(valid && cleaned !== "" ? cleaned : "0");

  useEffect(() => {
    if (!valid) return undefined;
    const timer = setTimeout(() => setSettled(cleaned === "" ? "0" : cleaned), 350);
    return () => clearTimeout(timer);
  }, [cleaned, valid]);

  return { settled, valid };
}

/** Debts in payoff order with today's balances, totals, the order and extra money to plan with, and debts paid off. */
export default function DebtsPage() {
  const today = toISODate(new Date());
  const [order, setOrder] = useState(() => readPreference(ORDER_KEY, DEFAULT_ORDER, (value) => ORDERS.some((option) => option.id === value)));
  const [extra, setExtra] = useState(() => readPreference(EXTRA_KEY, "", (value) => EXTRA_PATTERN.test(value)));
  const { settled, valid: extraValid } = useSettledExtra(extra);
  const overview = useDebtOverview(settled);
  const bills = useBills(false);
  const summary = useSummary(WINDOWS_FETCHED);
  const [dialog, setDialog] = useState(null);

  const createDebt = useCreateDebt();
  const updateDebt = useUpdateDebt();
  const deleteDebt = useDeleteDebt();
  const addBalance = useAddDebtBalance();
  const addPayment = useAddDebtPayment();

  const open = (kind, debt = null, amount = "") => {
    for (const mutation of [createDebt, updateDebt, deleteDebt, addBalance, addPayment]) mutation.reset();
    setDialog({ kind, debt, amount });
  };
  const close = () => setDialog(null);

  const chooseOrder = (value) => {
    setOrder(value);
    savePreference(ORDER_KEY, value);
  };
  const changeExtra = (value) => {
    setExtra(value);
    const cleaned = normalizeMoneyInput(value);
    if (cleaned === "" || EXTRA_PATTERN.test(cleaned)) savePreference(EXTRA_KEY, cleaned);
  };

  const header = (
    <header className="page-header">
      <h1>Debts</h1>
      <button type="button" className="button button-primary" onClick={() => open("add")}>
        Add debt
      </button>
    </header>
  );

  if (overview.isPending) {
    return (
      <section className="debts-page">
        {header}
        <p className="muted">Loading debts…</p>
      </section>
    );
  }
  if (overview.isError) {
    return (
      <section className="debts-page">
        {header}
        <div className="form-error" role="alert">
          <p>Couldn't load debts: {overview.error.message}</p>
          <button type="button" className="button" onClick={() => overview.refetch()}>
            Try again
          </button>
        </div>
      </section>
    );
  }

  const data = overview.data;
  const plan = data.plans.find((candidate) => candidate.order === order) ?? data.plans[0];
  const ordered = inPlanOrder(data.debts, plan);
  const linked = new Set([...data.debts, ...data.paid_off].map((debt) => debt.bill_id).filter(Boolean));
  const linkableBills = (debt) =>
    (bills.data ?? []).filter((bill) => !bill.savings_goal_id && (!linked.has(bill.id) || bill.id === debt?.bill_id));
  const debt = dialog?.debt;

  return (
    <section className="debts-page">
      {header}

      {data.debts.length === 0 ? (
        <div className="empty-state">
          <p>No open debts. Add a credit card or loan to see what it costs and which to pay off first.</p>
        </div>
      ) : (
        <>
          <dl className="debt-totals">
            <div>
              <dt>Total debt</dt>
              <dd>{formatMoney(data.totals.total_debt)}</dd>
            </div>
            <div>
              <dt>Monthly payments</dt>
              <dd>{formatMoney(data.totals.monthly_payments)}</dd>
            </div>
            <div>
              <dt>Interest, next 12 months</dt>
              <dd>{formatMoney(data.totals.interest_next_12_months)}</dd>
            </div>
            <div>
              <dt>Annual fees, next 12 months</dt>
              <dd>{formatMoney(data.totals.fees_next_12_months)}</dd>
            </div>
          </dl>

          <PayoffPlans
            plans={data.plans}
            order={plan.order}
            onOrderChange={chooseOrder}
            extra={extra}
            onExtraChange={changeExtra}
            extraError={extraValid ? undefined : "Enter an amount, like 150 or 150.00."}
            extraIsZero={Number(settled) === 0}
            suggestion={summary.isSuccess ? suggestExtra(summary.data.windows, today) : null}
            firstDebtName={ordered.find((item) => item.in_repayment)?.name}
            onPayNow={(amount) => open("payment", ordered.find((item) => item.in_repayment), amount)}
          />

          <section aria-labelledby="pay-first-title">
            <h2 id="pay-first-title" className="debts-list-title">
              Pay off in this order
            </h2>
            <ol className="debt-list">
              {ordered.map((item, index) => (
                <DebtCard
                  key={item.id}
                  debt={item}
                  rank={index + 1}
                  reason={payoffReason(item, plan.order)}
                  planPayoff={plan.paid_off_on[item.id]}
                  onUpdateBalance={() => open("balance", item)}
                  onLogPayment={() => open("payment", item)}
                  onEdit={() => open("edit", item)}
                  onPaidOff={() => open("paid-off", item)}
                  onDelete={() => open("delete", item)}
                />
              ))}
            </ol>
          </section>
        </>
      )}

      {data.paid_off.length > 0 && (
        <section className="week-card paid-off-list" aria-labelledby="paid-off-title">
          <h2 id="paid-off-title">Paid off</h2>
          <ul>
            {data.paid_off.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>{item.name}</strong> <span className="tag">{kindLabel(item.kind)}</span>
                  <span className="muted small">
                    {" "}
                    Paid off {formatDate(item.paid_off_on)}
                    {item.closed_on ? `, closed ${formatDate(item.closed_on)}` : item.kind === "credit_card" ? ", still open" : ""}
                  </span>
                </span>
                <span className="row-actions">
                  {item.kind === "credit_card" && !item.closed_on && (
                    <button
                      type="button"
                      className="button button-small"
                      onClick={() => updateDebt.mutate({ id: item.id, changes: { closed_on: today } })}
                      aria-label={`Mark ${item.name} closed`}
                    >
                      Mark closed
                    </button>
                  )}
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => updateDebt.mutate({ id: item.id, changes: { paid_off_on: null, closed_on: null } })}
                    aria-label={`Reopen ${item.name}`}
                  >
                    Reopen
                  </button>
                </span>
              </li>
            ))}
          </ul>
          {!dialog && updateDebt.isError && (
            <p className="form-error" role="alert">
              Couldn't update: {updateDebt.error.message}
            </p>
          )}
        </section>
      )}

      {(dialog?.kind === "add" || dialog?.kind === "edit") && (
        <Modal title={debt ? `Edit ${debt.name}` : "Add debt"} onClose={close}>
          <DebtForm
            debt={debt}
            bills={linkableBills(debt)}
            today={today}
            saving={createDebt.isPending || updateDebt.isPending}
            serverError={(debt ? updateDebt.error : createDebt.error)?.message}
            onSubmit={(payload) =>
              debt
                ? updateDebt.mutate({ id: debt.id, changes: payload }, { onSuccess: close })
                : createDebt.mutate(payload, { onSuccess: close })
            }
            onCancel={close}
          />
        </Modal>
      )}

      {dialog?.kind === "balance" && (
        <Modal title={`Update balance for ${debt.name}`} onClose={close}>
          <AmountDateForm
            amountLabel="Statement balance"
            dateLabel="Statement date"
            hint="From your latest statement. Payments logged before this are treated as already in it."
            allowZero
            submitLabel="Save balance"
            today={today}
            saving={addBalance.isPending}
            serverError={addBalance.error?.message}
            onSubmit={({ amount, date }) =>
              addBalance.mutate({ id: debt.id, body: { amount, as_of_date: date } }, { onSuccess: close })
            }
            onCancel={close}
          />
        </Modal>
      )}

      {dialog?.kind === "payment" && (
        <Modal title={`Log a payment for ${debt.name}`} onClose={close}>
          <AmountDateForm
            amountLabel="Payment"
            dateLabel="Paid on"
            hint={
              debt.bill_name
                ? `For money paid outside the “${debt.bill_name}” bill, like a lump sum. That bill's payments count on their own.`
                : "A payment toward this debt."
            }
            submitLabel="Log payment"
            initialAmount={dialog.amount}
            today={today}
            saving={addPayment.isPending}
            serverError={addPayment.error?.message}
            onSubmit={({ amount, date }) =>
              addPayment.mutate({ id: debt.id, body: { amount, paid_on: date } }, { onSuccess: close })
            }
            onCancel={close}
          />
        </Modal>
      )}

      {dialog?.kind === "paid-off" && (
        <ConfirmDialog
          title={`Mark ${debt.name} paid off?`}
          busy={updateDebt.isPending}
          error={updateDebt.error?.message}
          onCancel={close}
          actions={
            debt.kind === "credit_card"
              ? [
                  {
                    label: "Paid off, keep open",
                    onClick: () => updateDebt.mutate({ id: debt.id, changes: { paid_off_on: today } }, { onSuccess: close }),
                  },
                  {
                    label: "Paid off and closed",
                    onClick: () =>
                      updateDebt.mutate({ id: debt.id, changes: { paid_off_on: today, closed_on: today } }, { onSuccess: close }),
                  },
                ]
              : [
                  {
                    label: "Mark paid off",
                    onClick: () => updateDebt.mutate({ id: debt.id, changes: { paid_off_on: today } }, { onSuccess: close }),
                  },
                ]
          }
        >
          <p>It moves to the Paid off list and leaves the payoff order.</p>
          {debt.kind === "credit_card" && debt.annual_fee && (
            <p className="muted">
              Its {formatMoney(debt.annual_fee)} annual fee keeps coming while the card is open. Closing a card lowers your
              total available credit, which can lower credit scores for a while.
            </p>
          )}
        </ConfirmDialog>
      )}

      {dialog?.kind === "delete" && (
        <ConfirmDialog
          title={`Delete ${debt.name}?`}
          busy={deleteDebt.isPending}
          error={deleteDebt.error?.message}
          onCancel={close}
          actions={[
            { label: "Mark paid off instead", onClick: () => open("paid-off", debt) },
            { label: "Delete permanently", danger: true, onClick: () => deleteDebt.mutate(debt.id, { onSuccess: close }) },
          ]}
        >
          <p>
            This permanently removes <strong>{debt.name}</strong> with its statement and payment history. It can't be undone.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}
