import { Link, useLocation } from "react-router";
import { useEarners, useHouseholdSettings } from "../api/hooks.js";

/** Points to Settings until there is a household payday and at least one person; hidden on Settings itself. */
export default function SetupBanner() {
  const { pathname } = useLocation();
  const settings = useHouseholdSettings();
  const earners = useEarners();

  if (pathname.startsWith("/settings") || !settings.isSuccess || !earners.isSuccess) return null;

  const missing = [];
  if (settings.data === null) missing.push("your payday");
  if (earners.data.length === 0) missing.push("each person's pay");
  if (missing.length === 0) return null;

  return (
    <p className="setup-banner">
      Finish setting up: add {missing.join(" and ")} in <Link to="/settings">Settings</Link> to see paydays and
      expected income.
    </p>
  );
}
