import { type ReporterDescription, defineConfig, devices } from "@playwright/test";
import { API_PORT, BACKEND, FRONTEND, PYTHON, SESSION_FILE, TIME_ZONE, WEB_PORT, backendEnv } from "./environment";

const baseURL = `http://localhost:${WEB_PORT}`;

/** These rules read the page's code, so checking them in one browser is enough. */
const ACCESSIBILITY = "accessibility.spec.ts";

const ciReporters: ReporterDescription[] = process.env.CI ? [["github"]] : [];

/**
 * Browser tests against the production build, the real API and a real Postgres database of their own.
 * Tests share that database, so they run one at a time. There are no retries: a test that only passes sometimes
 * should be fixed rather than hidden.
 */
export default defineConfig({
  testDir: "./tests",
  globalSetup: "./global-setup.ts",
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  outputDir: "./test-results",
  reporter: [["list"], ["html", { open: "never", outputFolder: "./playwright-report", title: "Household Bill Planner: browser tests" }], ...ciReporters],
  use: {
    baseURL,
    storageState: SESSION_FILE,
    timezoneId: TIME_ZONE,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", testIgnore: ACCESSIBILITY, use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", testIgnore: ACCESSIBILITY, use: { ...devices["Desktop Safari"] } },
  ],
  webServer: [
    {
      name: "api",
      command: `"${PYTHON}" -m uvicorn app.main:app --port ${API_PORT}`,
      cwd: BACKEND,
      env: backendEnv(),
      url: `http://127.0.0.1:${API_PORT}/api/health`,
    },
    {
      name: "web",
      command: `npm run build && npm run preview -- --port ${WEB_PORT} --strictPort`,
      cwd: FRONTEND,
      env: { API_URL: `http://127.0.0.1:${API_PORT}` },
      url: baseURL,
    },
  ],
});
