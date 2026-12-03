import ThemeToggle from "../ThemeToggle.jsx";

/** Settings card for choosing light, dark, or following the system, saved in this browser. */
export default function AppearanceCard() {
  return (
    <section className="settings-card" aria-labelledby="appearance-title">
      <h2 id="appearance-title">Appearance</h2>
      <p className="muted small">Saved in this browser. System follows your device's light or dark setting.</p>
      <ThemeToggle />
    </section>
  );
}
