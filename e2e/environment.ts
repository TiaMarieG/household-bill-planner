import { execFileSync } from "node:child_process";
import path from "node:path";

export const BACKEND = path.resolve(import.meta.dirname, "../backend");
export const FRONTEND = path.resolve(import.meta.dirname, "../frontend");
export const PYTHON = process.env.E2E_PYTHON ?? "python";
export const API_PORT = 8010;
export const WEB_PORT = 4180;
export const SESSION_FILE = path.resolve(import.meta.dirname, ".auth/session.json");

/** The browser and the server must agree on what day it is, so both use this time zone. */
export const TIME_ZONE = "America/Los_Angeles";

/** The sample account that app/seed.py creates. */
export const DEMO_USER = { email: "demo@example.com", password: "sample-data-only" };

/** Settings for backend commands. Refuses any database not named for these tests, because every test wipes it. */
export function backendEnv(): Record<string, string> {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) throw new Error("E2E_DATABASE_URL is not set. Start these tests with `npm run e2e` from the repo root.");
  if (!new URL(url).pathname.endsWith("_e2e")) {
    throw new Error("E2E_DATABASE_URL must name a database ending in _e2e, because the tests delete everything in it.");
  }
  return { DATABASE_URL: url, HOUSEHOLD_TIMEZONE: TIME_ZONE, APP_ENV: "development", DEMO_MODE: "false", SERVERLESS: "false" };
}

/** Run a backend module, such as alembic or the sample data loader, against the browser-test database. */
export function runBackend(...args: string[]): void {
  execFileSync(PYTHON, ["-m", ...args], { cwd: BACKEND, env: { ...process.env, ...backendEnv() }, stdio: "pipe" });
}
