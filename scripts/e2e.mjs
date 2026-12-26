import path from "node:path";
import { ROOT, createDatabase, readEnv, requireSetup, run, runOrFail, startDatabase, step, venvPython } from "./lib.mjs";

const DATABASE = "bill_planner_e2e";
const PLAYWRIGHT = path.join(ROOT, "node_modules", "@playwright", "test", "cli.js");

requireSetup();
startDatabase();
createDatabase(DATABASE);

step("Checking browsers (the first run downloads them)");
runOrFail(process.execPath, [PLAYWRIGHT, "install"], {}, "Could not install the browsers.");

step("Browser tests (Playwright)");
process.env.E2E_PYTHON = venvPython();
process.env.E2E_DATABASE_URL = readEnv().DATABASE_URL.replace(/\/[^/?]+(\?.*)?$/, `/${DATABASE}$1`);
process.exit(run(process.execPath, [PLAYWRIGHT, "test", "-c", "e2e", ...process.argv.slice(2)]));
