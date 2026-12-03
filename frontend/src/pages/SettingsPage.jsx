import { useState } from "react";
import {
  useCreateEarner,
  useDeleteEarner,
  useEarners,
  useHouseholdSettings,
  useSavings,
  useUpdateEarner,
} from "../api/hooks.js";
import ConfirmDialog from "../components/ConfirmDialog.jsx";
import Modal from "../components/Modal.jsx";
import AccountCard from "../components/settings/AccountCard.jsx";
import AppearanceCard from "../components/settings/AppearanceCard.jsx";
import EarnerForm from "../components/settings/EarnerForm.jsx";
import WeeksStartCard from "../components/settings/WeeksStartCard.jsx";
import { describePay, describePayPeriod, describePayday } from "../lib/earners.js";
import "./SettingsPage.css";

/** "1:2026-11-27:1,2:2026-12-03:2": changes when anyone active is added, archived or paid on new days. */
function peopleKey(people) {
  return people.map((person) => `${person.id}:${person.anchor_payday}:${person.weeks_per_period}`).join(",");
}

/** Each person's pay settings with add, edit, archive and delete, where weeks start, appearance, and your own account. */
export default function SettingsPage() {
  const settings = useHouseholdSettings();
  const [showArchived, setShowArchived] = useState(false);
  const earners = useEarners(showArchived);
  const savings = useSavings();
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const createEarner = useCreateEarner();
  const updateEarner = useUpdateEarner();
  const deleteEarner = useDeleteEarner();

  const editingEarner = editing === "new" ? null : editing;
  const activePeople = earners.isSuccess ? earners.data.filter((earner) => earner.is_active) : [];
  const savingsGoals = savings.data?.goals.filter((goal) => goal.per_payday !== null) ?? [];
  const saveError = (editingEarner ? updateEarner.error : createEarner.error)?.message;

  const openForm = (earner) => {
    createEarner.reset();
    updateEarner.reset();
    setEditing(earner ?? "new");
  };

  const save = (payload, savingsAmounts) => {
    const options = { onSuccess: () => setEditing(null) };
    if (editingEarner) updateEarner.mutate({ id: editingEarner.id, changes: payload, savingsAmounts }, options);
    else createEarner.mutate(payload, options);
  };

  const setActive = (earner, isActive, onSuccess) =>
    updateEarner.mutate({ id: earner.id, changes: { is_active: isActive } }, { onSuccess });

  return (
    <section className="settings-page">
      <h1>Settings</h1>

      <section className="settings-card" aria-labelledby="people-title">
        <header className="page-header">
          <h2 id="people-title">People</h2>
          <button type="button" className="button button-primary" onClick={() => openForm(null)}>
            Add person
          </button>
        </header>
        <label className="checkbox">
          <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
          Show archived people
        </label>

        {earners.isError && (
          <div className="form-error" role="alert">
            <p>Couldn't load people: {earners.error.message}</p>
            <button type="button" className="button" onClick={() => earners.refetch()}>
              Try again
            </button>
          </div>
        )}
        {!deleting && !editing && updateEarner.isError && (
          <p className="form-error" role="alert">
            Couldn't update: {updateEarner.error.message}
          </p>
        )}
        {earners.isSuccess && earners.data.length === 0 && (
          <div className="empty-state">
            <p>Add each person who brings in pay so paydays and expected income can be estimated.</p>
          </div>
        )}

        {earners.isSuccess && earners.data.length > 0 && (
          <ul className="people-list">
            {earners.data.map((earner) => (
              <li key={earner.id} className={earner.is_active ? "person" : "person is-archived"}>
                <div className="person-details">
                  <h3>
                    {earner.name}
                    {!earner.is_active && <span className="tag">Archived</span>}
                  </h3>
                  <p>
                    {describePay(earner)} · {Number(earner.withholding_percent)}% withheld
                  </p>
                  <p className="muted">
                    {describePayday(earner.anchor_payday, earner.weeks_per_period)}.{" "}
                    {describePayPeriod(
                      earner.anchor_payday,
                      earner.weeks_per_period,
                      earner.days_from_period_end_to_payday
                    )}
                    .
                  </p>
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => openForm(earner)}
                    aria-label={`Edit ${earner.name}`}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => setActive(earner, !earner.is_active)}
                    aria-label={`${earner.is_active ? "Archive" : "Restore"} ${earner.name}`}
                  >
                    {earner.is_active ? "Archive" : "Restore"}
                  </button>
                  <button
                    type="button"
                    className="button button-small button-danger-text"
                    onClick={() => {
                      deleteEarner.reset();
                      updateEarner.reset();
                      setDeleting(earner);
                    }}
                    aria-label={`Delete ${earner.name}`}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {settings.isPending && <p className="muted">Loading settings…</p>}
      {settings.isError && (
        <div className="form-error" role="alert">
          <p>Couldn't load settings: {settings.error.message}</p>
          <button type="button" className="button" onClick={() => settings.refetch()}>
            Try again
          </button>
        </div>
      )}
      {settings.isSuccess && earners.isSuccess && (
        <WeeksStartCard
          key={`${settings.data ? "set" : "unset"}|${peopleKey(activePeople)}`}
          settings={settings.data}
          people={activePeople}
          goals={savingsGoals}
        />
      )}

      <AppearanceCard />

      <AccountCard />

      {editing && (
        <Modal
          title={editingEarner ? `Edit ${editingEarner.name}` : "Add person"}
          onClose={() => setEditing(null)}
          className="modal-wide"
        >
          <EarnerForm
            earner={editingEarner}
            setsWeeks={Boolean(editingEarner) && settings.data?.follows_earner_id === editingEarner.id}
            savingsGoals={savingsGoals}
            saving={createEarner.isPending || updateEarner.isPending}
            serverError={saveError}
            onSubmit={save}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          busy={deleteEarner.isPending || updateEarner.isPending}
          error={(deleteEarner.error ?? updateEarner.error)?.message}
          onCancel={() => setDeleting(null)}
          actions={[
            ...(deleting.is_active
              ? [{ label: "Archive instead", onClick: () => setActive(deleting, false, () => setDeleting(null)) }]
              : []),
            {
              label: "Delete permanently",
              danger: true,
              onClick: () => deleteEarner.mutate(deleting.id, { onSuccess: () => setDeleting(null) }),
            },
          ]}
        >
          <p>
            This permanently removes <strong>{deleting.name}</strong> and every week of hours recorded for them. It
            can't be undone.
          </p>
          {deleting.is_active && (
            <p className="muted">To stop counting their pay but keep their history, archive them instead.</p>
          )}
        </ConfirmDialog>
      )}
    </section>
  );
}
