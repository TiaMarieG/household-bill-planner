import { Navigate, Route, Routes } from "react-router";
import { ApiError } from "./api/client.js";
import { useMe } from "./api/hooks.js";
import Layout from "./components/Layout.jsx";
import CalendarPage from "./pages/CalendarPage.jsx";
import PlanPage from "./pages/PlanPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";

/** The sign-in page until someone is signed in, then the page routes inside the shared layout; old Week and Bills links open those panels on the calendar. */
export default function App() {
  const me = useMe();

  if (me.isPending) return <p className="app-loading">Loading…</p>;
  if (me.isError) {
    return (
      <div className="app-loading" role="alert">
        <p>
          {me.error instanceof ApiError
            ? `The server ran into a problem (error ${me.error.status}). Try again in a minute.`
            : "Can't reach the server. Check your internet connection."}
        </p>
        <button type="button" className="button" onClick={() => me.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  if (me.data === null) return <LoginPage />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<CalendarPage />} />
        <Route path="week" element={<Navigate to="/?open=paychecks" replace />} />
        <Route path="bills" element={<Navigate to="/?open=bills" replace />} />
        <Route path="debts" element={<PlanPage />} />
        <Route path="savings" element={<Navigate to="/debts?view=savings" replace />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
