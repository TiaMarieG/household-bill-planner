# Development

**Prerequisites:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) (running),
Python 3.11+, Node.js 22.22+ or 24.15+ (check with `node --version`). Works in Git Bash, PowerShell and macOS/Linux terminals.

```bash
npm run setup      # once, and again after pulling changes that add packages or migrations
npm run seed       # optional: fake sample data, plus a demo sign-in it prints
npm run dev        # every time: database + API + web app, with live reload
```

To sign in with your own account instead of the demo one, create it once:

```bash
npm run user -- create you@example.com "Your name"    # asks for a password (12+ characters)
```

- App: http://localhost:5173
- API docs: http://localhost:8000/docs

Press `Ctrl+C` to stop the API and web app. The database keeps running in the
background; stop it with `npm run db:stop`.

## Commands

| Command           | What it does                                                                 |
| ----------------- | ---------------------------------------------------------------------------- |
| `npm run setup`   | Creates `.env` (random local DB password) if missing, creates `backend/.venv`, installs Python and npm packages (root and frontend, exactly as the lockfiles list them; stop `npm run dev` first), starts Postgres, creates the test database, applies migrations. Safe to rerun. |
| `npm run dev`     | Starts Postgres, applies any new migrations, then runs the API and web app together. |
| `npm test`        | Runs backend (pytest) and frontend (Vitest) tests and reports both.          |
| `npm run lint`    | Runs ruff on the backend and ESLint, stylelint and knip on the frontend, and reports both. |
| `npm run seed`    | Fills an empty local database with fake sample data (dates relative to today). Add `-- --reset` to replace existing data. Refuses to run when `APP_ENV=production`. |
| `npm run user`    | Manages sign-in accounts: `-- create EMAIL NAME`, `-- list`, `-- set-password EMAIL` (forgotten password; signs them out everywhere), `-- deactivate EMAIL`, `-- activate EMAIL`. |
| `npm run db:stop` | Stops the Postgres container. Data is kept.                                  |

There is one `.env` in the repo root, read by both Docker Compose and the backend.
`HOUSEHOLD_TIMEZONE` (for example `America/Los_Angeles`) sets which time zone "today"
means for due dates and what counts as overdue; left blank, it uses your computer's time zone, which is
right for local use. A hosted server runs on UTC, so set it there.
You never need to activate the virtual environment; the scripts call its Python directly.

## Resetting the database

```bash
docker compose down -v    # deletes all local data
npm run setup
```

The container creates `bill_planner` for the app; `npm run setup` and `npm run dev`
create `bill_planner_test` for tests if it is missing. If Postgres won't start,
`docker compose logs db` shows why.

## Running one test suite

Database tests run against `TEST_DATABASE_URL`. Locally, if the database isn't running,
they are skipped and the reason is printed.

```bash
cd backend && .venv/Scripts/python -m pytest     # macOS/Linux: .venv/bin/python
cd frontend && npm test
```

## Schema changes

Run from `backend/` with the virtual environment's Python
(`.venv/Scripts/python` on Windows, `.venv/bin/python` on macOS/Linux):

```bash
python -m alembic revision --autogenerate -m "describe the change"   # review the generated file
python -m alembic upgrade head
python -m alembic check                                              # models and migrations agree
```
