# Deploying to Vercel and Neon (free tiers)

Two sites run from this one repository:

| Site    | Who uses it                 | Database                         | Sign-in                       |
| ------- | --------------------------- | -------------------------------- | ----------------------------- |
| Private | the household, real data    | Neon project `bill-planner`      | email and password            |
| Demo    | anyone (portfolio visitors) | Neon project `bill-planner-demo` | one "Explore the demo" button |

Each Vercel project serves the built React app and runs the FastAPI backend as a function,
with `/api/*` routed to the backend (see `vercel.json`). Pushing to the default branch runs
the tests, then applies database migrations to both databases; Vercel redeploys both sites
from the same push. The demo data is replaced every night by a GitHub Actions workflow.

Both providers' free plans cover this: Vercel Hobby is for personal, non-commercial use, and
Neon's free plan gives each project 1 GB of storage and suspends the database after 5 idle
minutes (it wakes in well under a second).

## 1. Create the two databases (Neon)

1. Sign up at [neon.com](https://neon.com) and create a project named `bill-planner`.
   Pick the AWS region closest to your Vercel functions (Vercel's default region is
   Washington, D.C.; check **Settings → Functions** in Vercel).
2. Create a second project, `bill-planner-demo`, in the same region.
3. For each project, open **Connect** and copy two connection strings:
   - **Pooled** (connection pooling on; the hostname contains `-pooler`), for the website.
   - **Direct** (pooling off), for migrations and the command line.

Plain `postgres://` strings work as they are; the app adds the driver name itself.

## 2. Let GitHub migrate the databases

In GitHub: **Settings → Secrets and variables → Actions → New repository secret**:

| Secret                             | Value                               |
| ---------------------------------- | ----------------------------------- |
| `PRODUCTION_DATABASE_URL_UNPOOLED` | direct string for `bill-planner`      |
| `DEMO_DATABASE_URL_UNPOOLED`       | direct string for `bill-planner-demo` |

Then run the workflows once by hand (**Actions** tab):

1. **CI → Run workflow** (on the default branch): after the tests pass, its **Migrate
   hosted databases** job creates the tables in both databases.
2. **Reset demo data → Run workflow** fills the demo database with sample data.

Secrets are never shown in logs or passed to pull requests from forks. Without these
secrets, both jobs skip themselves, so forks of this repo still pass CI.

## 3. Create your accounts on the private database

There is no sign-up page, so create each person's account from your computer, pointing the
command at the private database's **direct** string. Run these from the `backend` folder
(the Python environment is `backend/.venv`, and Python needs to find the `app` folder):

**PowerShell** (hides the password as you type):

```powershell
cd backend
$env:DATABASE_URL = "<direct string for bill-planner>"
.venv\Scripts\python -m app.users create you@example.com "Your name"
.venv\Scripts\python -m app.users create partner@example.com "Their name"
Remove-Item Env:DATABASE_URL
```

**Git Bash** (works, but the password is visible while you type). Keep the single quotes:
Neon's strings contain `&`, which Bash would otherwise treat as a command separator.

```bash
cd backend
DATABASE_URL='<direct string for bill-planner>' .venv/Scripts/python -m app.users create you@example.com "Your name"
```

The same command with `list`, `set-password EMAIL`, `deactivate EMAIL` or `activate EMAIL`
manages accounts later. (`npm run user` always uses the local Docker database.)

## 4. Create the two Vercel projects

For each site: in Vercel, **Add New → Project**, import this GitHub repository, set
**Framework Preset** to **Services** (it reads `vercel.json`), add the environment variables
below, and deploy.

**Private site** (e.g. project name `bill-planner-yourname`):

| Variable             | Value                                 |
| -------------------- | ------------------------------------- |
| `DATABASE_URL`       | pooled string for `bill-planner`      |
| `APP_ENV`            | `production`                          |
| `SERVERLESS`         | `true`                                |
| `HOUSEHOLD_TIMEZONE` | `America/Los_Angeles` (or your zone)  |

Set these for the **Production** environment only. Preview deployments (built for every
branch you push) then have no database and can't touch real data.

**Demo site** (e.g. `bill-planner-demo`):

| Variable             | Value                                 |
| -------------------- | ------------------------------------- |
| `DATABASE_URL`       | pooled string for `bill-planner-demo` |
| `APP_ENV`            | `demo`                                |
| `DEMO_MODE`          | `true`                                |
| `SERVERLESS`         | `true`                                |
| `HOUSEHOLD_TIMEZONE` | `America/Los_Angeles`                 |

The app refuses to start if `DEMO_MODE=true` is combined with `APP_ENV=production`, so the
password-free demo sign-in can't be switched on for the private site by mistake.

`SERVERLESS=true` turns off the app's own connection pool and server-side prepared
statements: each function instance is short-lived, so Neon's pooler (PgBouncer, the
`-pooler` hostname) shares connections instead.

## 5. Check it works

- Private site: the sign-in page appears; sign in with the account from step 3.
- Demo site: **Explore the demo** opens the sample household with a "Demo with sample data"
  notice; Settings says password changes are turned off.
- `https://<site>/api/health` returns `{"status": "ok", "env": "...", "demo": ...}`.

## How changes ship

1. Push to the default branch.
2. CI runs the tests; if they pass, **Migrate hosted databases** runs `alembic upgrade head`
   on both databases (Postgres applies each migration in a transaction, so a failure or a
   cancelled run leaves the schema unchanged).
3. Vercel builds and deploys both sites from the same push, in parallel with CI.
4. **Check the live demo** waits for that deployment, then opens the demo and visits every page.
5. **Publish the test report** puts the browser-test report on GitHub Pages. It needs
   **Settings → Pages → Source** set to **GitHub Actions**. In a fork, steps 4 and 5 are skipped.

Because steps 2 and 3 run side by side, new code can be live a minute or two before its
migration lands. Keep migrations additive (add columns and tables first, remove old ones in
a later push) so the old code and the new schema, or the new code and the old schema, still
work together for those minutes.

## If a site shows an error

- **"The server ran into a problem (error 500)"**, or `/api/health` shows
  `FUNCTION_INVOCATION_FAILED`: the backend crashed while starting. Open the Vercel project's
  **Logs**, filter to errors, and read the last lines of the red traceback.
  - `Fix these environment variables:` names each missing or invalid setting (values are
    never printed). Fix them under **Settings → Environment Variables**, then **Redeploy**.
  - Environment variable changes only apply to deployments built after the change, so
    always redeploy after editing them (**Deployments → ⋯ → Redeploy**).
  - `ModuleNotFoundError`: the build didn't install the backend's packages. Vercel installs
    them from `backend/pyproject.toml` and `backend/uv.lock`, so check that both were committed.
- **Sign-in works but pages fail** with a database error in the logs: check that the
  **Migrate hosted databases** job ran for that database (step 2).

## Things to know

- **First request after a quiet spell is slower:** the database wakes from suspend and the
  function starts cold, typically a second or two in total.
- **Scheduled workflows pause on idle repos:** GitHub disables schedules in public repos
  after 60 days without activity. If the demo stops resetting, re-enable **Reset demo
  data** in the Actions tab (or push a commit).
- **Logs:** Vercel → project → **Logs** shows backend errors; Neon → **Monitoring** shows
  database activity.
