import { useState } from "react";
import { Link } from "react-router";
import { ApiError } from "../api/client.js";
import { useAddSavingsBalance, useCreateGoal, useDeleteGoal, useSavings, useUpdateGoal } from "../api/hooks.js";
import ConfirmDialog from "../components/ConfirmDialog.jsx";
import Modal from "../components/Modal.jsx";
import AmountDateForm from "../components/debts/AmountDateForm.jsx";
import GoalCard from "../components/savings/GoalCard.jsx";
import GoalForm from "../components/savings/GoalForm.jsx";
import { formatMoney, toISODate } from "../lib/format.js";
import "./DebtsPage.css";
import "./SavingsPage.css";

/** Savings goals with today's balances, what moves in each payday, progress to targets, and archived goals. */
export default function SavingsPage() {
  const today = toISODate(new Date());
  const savings = useSavings();
  const [dialog, setDialog] = useState(null);
  const createGoal = useCreateGoal();
  const updateGoal = useUpdateGoal();
  const deleteGoal = useDeleteGoal();
  const addBalance = useAddSavingsBalance();

  const open = (kind, goal = null) => {
    for (const mutation of [createGoal, updateGoal, deleteGoal, addBalance]) mutation.reset();
    setDialog({ kind, goal });
  };
  const close = () => setDialog(null);
  const goal = dialog?.goal;
  const createError = createGoal.error;
  const needsPayday = createError instanceof ApiError && createError.status === 409;

  const header = (
    <header className="page-header">
      <h1>Savings</h1>
      <button type="button" className="button button-primary" onClick={() => open("add")}>
        Add goal
      </button>
    </header>
  );

  if (savings.isPending) {
    return (
      <section className="debts-page">
        {header}
        <p className="muted">Loading savings…</p>
      </section>
    );
  }
  if (savings.isError) {
    return (
      <section className="debts-page">
        {header}
        <div className="form-error" role="alert">
          <p>Couldn't load savings: {savings.error.message}</p>
          <button type="button" className="button" onClick={() => savings.refetch()}>
            Try again
          </button>
        </div>
      </section>
    );
  }

  const data = savings.data;
  return (
    <section className="debts-page">
      {header}

      {data.goals.length === 0 ? (
        <div className="empty-state">
          <p>No savings goals yet. Add one to set aside an amount every payday and watch it grow.</p>
        </div>
      ) : (
        <>
          <dl className="debt-totals savings-totals">
            <div>
              <dt>Total saved</dt>
              <dd>{formatMoney(data.total_saved)}</dd>
            </div>
            <div>
              <dt>Every payday</dt>
              <dd>{formatMoney(data.per_payday)}</dd>
            </div>
            <div>
              <dt>About a month</dt>
              <dd>{formatMoney(data.per_month)}</dd>
            </div>
          </dl>
          <ul className="debt-list">
            {data.goals.map((item) => (
              <GoalCard
                key={item.id}
                goal={item}
                onUpdateBalance={() => open("balance", item)}
                onEdit={() => open("edit", item)}
                onArchive={() => updateGoal.mutate({ id: item.id, changes: { is_active: false } })}
                onDelete={() => open("delete", item)}
              />
            ))}
          </ul>
        </>
      )}

      {!dialog && updateGoal.isError && (
        <p className="form-error" role="alert">
          Couldn't update: {updateGoal.error.message}
        </p>
      )}

      {data.archived.length > 0 && (
        <section className="week-card paid-off-list" aria-labelledby="archived-goals-title">
          <h2 id="archived-goals-title">Archived</h2>
          <ul>
            {data.archived.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>{item.name}</strong> <span className="muted small">{formatMoney(item.current_balance)}</span>
                </span>
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => updateGoal.mutate({ id: item.id, changes: { is_active: true } })}
                  aria-label={`Restore ${item.name}`}
                >
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(dialog?.kind === "add" || dialog?.kind === "edit") && (
        <Modal title={goal ? `Edit ${goal.name}` : "Add savings goal"} onClose={close}>
          {needsPayday && (
            <p className="form-warning">
              Set your household payday in <Link to="/settings">Settings</Link> first, so savings know when to move.
            </p>
          )}
          <GoalForm
            goal={goal}
            today={today}
            saving={createGoal.isPending || updateGoal.isPending}
            serverError={needsPayday ? null : (goal ? updateGoal.error : createError)?.message}
            onSubmit={(payload) =>
              goal
                ? updateGoal.mutate({ id: goal.id, changes: payload }, { onSuccess: close })
                : createGoal.mutate(payload, { onSuccess: close })
            }
            onCancel={close}
          />
        </Modal>
      )}

      {dialog?.kind === "balance" && (
        <Modal title={`Update balance for ${goal.name}`} onClose={close}>
          <AmountDateForm
            amountLabel="Balance"
            dateLabel="As of"
            hint="What the savings account shows. Transfers marked paid before this are treated as already in it."
            allowZero
            submitLabel="Save balance"
            today={today}
            saving={addBalance.isPending}
            serverError={addBalance.error?.message}
            onSubmit={({ amount, date }) => addBalance.mutate({ id: goal.id, body: { amount, as_of_date: date } }, { onSuccess: close })}
            onCancel={close}
          />
        </Modal>
      )}

      {dialog?.kind === "delete" && (
        <ConfirmDialog
          title={`Delete ${goal.name}?`}
          busy={deleteGoal.isPending || updateGoal.isPending}
          error={(deleteGoal.error ?? updateGoal.error)?.message}
          onCancel={close}
          actions={[
            {
              label: "Archive instead",
              onClick: () => updateGoal.mutate({ id: goal.id, changes: { is_active: false } }, { onSuccess: close }),
            },
            { label: "Delete permanently", danger: true, onClick: () => deleteGoal.mutate(goal.id, { onSuccess: close }) },
          ]}
        >
          <p>
            This removes <strong>{goal.name}</strong>, its balance history, and its transfer bill with every payday's status.
            It can't be undone.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}
