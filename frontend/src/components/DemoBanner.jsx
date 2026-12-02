import { useHealth } from "../api/hooks.js";

/** On the public demo, a reminder that the data is fake and is replaced every night. */
export default function DemoBanner() {
  const health = useHealth();
  if (!health.data?.demo) return null;
  return (
    <p className="demo-banner">
      Demo with sample data. Change anything you like; it all resets every night.
    </p>
  );
}
