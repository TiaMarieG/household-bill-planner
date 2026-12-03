import { useSearchParams } from "react-router";
import DebtsPage from "./DebtsPage.jsx";
import SavingsPage from "./SavingsPage.jsx";

const VIEWS = [
  { id: "debts", label: "Debts" },
  { id: "savings", label: "Savings" },
];

/** The long-range money view: debts and savings, switched with a pair of buttons and kept in the address. */
export default function PlanPage() {
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "savings" ? "savings" : "debts";

  return (
    <div className="plan-page">
      <div className="plan-switch" role="group" aria-label="Show">
        {VIEWS.map((option) => (
          <button
            key={option.id}
            type="button"
            className="panel-toggle"
            aria-pressed={view === option.id}
            onClick={() => setParams(option.id === "debts" ? {} : { view: option.id })}
          >
            {option.label}
          </button>
        ))}
      </div>
      {view === "savings" ? <SavingsPage /> : <DebtsPage />}
    </div>
  );
}
