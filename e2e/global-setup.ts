import { type FullConfig, request } from "@playwright/test";
import { DEMO_USER, SESSION_FILE, runBackend } from "./environment";

/** Prepare the database once, then sign in and save the session so tests can start already signed in. */
export default async function globalSetup(config: FullConfig): Promise<void> {
  runBackend("alembic", "upgrade", "head");
  runBackend("app.seed", "--reset");

  const api = await request.newContext({ baseURL: config.projects[0]?.use.baseURL });
  const response = await api.post("/api/auth/login", { data: DEMO_USER });
  if (!response.ok()) throw new Error(`Could not sign in for the tests: ${response.status()} ${await response.text()}`);
  await api.storageState({ path: SESSION_FILE });
  await api.dispose();
}
