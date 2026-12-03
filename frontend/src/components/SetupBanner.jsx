import { Link, useLocation } from "react-router";
import { useEarners, useHouseholdSettings } from "../api/hooks.js";

/** Points to Settings until there is a person and a day the weeks start on; hidden on Settings itself. */
export default function SetupBanner() {
  const { pathname } = useLocation();
  const settings = useHouseholdSettings();
  const earners = useEarners();

  if (pathname.startsWith("/settings") || !settings.isSuccess || !earners.isSuccess) return null;

  if (earners.data.length > 0 && settings.data !== null) return null;
  const step = earners.data.length === 0 ? "add each person's pay" : "choose the day your weeks start on";

  return (
    <p className="setup-banner">
      Finish setting up: {step} in <Link to="/settings">Settings</Link> to see paydays and expected income.
    </p>
  );
}
