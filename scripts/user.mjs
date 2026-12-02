import { BACKEND, migrate, requireSetup, run, startDatabase, venvPython } from "./lib.mjs";

requireSetup();
startDatabase();
migrate();
process.exit(run(venvPython(), ["-m", "app.users", ...process.argv.slice(2)], { cwd: BACKEND }));
