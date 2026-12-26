import path from "node:path";
import { BACKEND, FRONTEND, ROOT, requireSetup, run, runNpm, step, venvPython } from "./lib.mjs";

requireSetup();

step("Backend lint (ruff)");
const backendStatus = run(venvPython(), ["-m", "ruff", "check", "."], { cwd: BACKEND });

step("Frontend lint (ESLint, stylelint, knip)");
const frontendStatus = runNpm(["run", "lint"], { cwd: FRONTEND });

step("Browser test types (TypeScript)");
const e2eStatus = run(process.execPath, [path.join(ROOT, "node_modules", "typescript", "bin", "tsc"), "-p", "e2e"]);

step("Results");
console.log(`backend:  ${backendStatus === 0 ? "passed" : "FAILED"}`);
console.log(`frontend: ${frontendStatus === 0 ? "passed" : "FAILED"}`);
console.log(`e2e:      ${e2eStatus === 0 ? "passed" : "FAILED"}`);
process.exit(backendStatus === 0 && frontendStatus === 0 && e2eStatus === 0 ? 0 : 1);
