import { BACKEND, FRONTEND, requireSetup, run, runNpm, step, venvPython } from "./lib.mjs";

requireSetup();

step("Backend lint (ruff)");
const backendStatus = run(venvPython(), ["-m", "ruff", "check", "."], { cwd: BACKEND });

step("Frontend lint (ESLint, stylelint, knip)");
const frontendStatus = runNpm(["run", "lint"], { cwd: FRONTEND });

step("Results");
console.log(`backend:  ${backendStatus === 0 ? "passed" : "FAILED"}`);
console.log(`frontend: ${frontendStatus === 0 ? "passed" : "FAILED"}`);
process.exit(backendStatus === 0 && frontendStatus === 0 ? 0 : 1);
