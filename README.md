# Household Bill Planner

[![CI](https://github.com/TiaMarieG/household-bill-planner/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/TiaMarieG/household-bill-planner/actions/workflows/ci.yml)

A shared bill planner for a two-income household. It tracks recurring bills (including
ones that don't fit a monthly cycle), estimates take-home pay from hours worked, and
answers the question that matters on payday: **after this week's bills, what's left?**

> **Status: in daily use by its two owners, still growing.** Each person signs in with
> their own account, and a separate demo site runs on sample data. The repository
> contains **no real financial data**; the screenshots use generated sample data.

![Calendar with the weeks ahead beside it: the bank balance, then each week's pay, total, bills and what's left](docs/screenshots/calendar-light.png)

<p>
  <img src="docs/screenshots/calendar-dark.png" alt="Calendar in dark mode with a chosen week highlighted and its paychecks beside it" width="68%">
  <img src="docs/screenshots/calendar-mobile.png" alt="The calendar at phone width, with the overdue bill flagged" width="27%">
</p>

![Bills panel beside the calendar with plain-English schedules and next due dates](docs/screenshots/bills-panel-light.png)

![Debts tab: totals, two payoff orders compared with $100 extra a month, and the fee card first in line](docs/screenshots/debts-light.png)

![Savings goals with what moves in each payday, progress to each target and when it gets there](docs/screenshots/savings-light.png)

![Settings: each person's pay, and the weeks starting on their shared Friday payday](docs/screenshots/settings-light.png)

## Features

**Built**

- **Recurring bills on any cycle:** common schedules are one choice (monthly, every 2 or
  4 weeks, every 30 days for a prescription, quarterly, yearly, one-time) and anything else
  is "Custom" (every N days, weeks or months). A bill due on the 31st lands on Feb 28, then
  back on Mar 31.
- **Every week as one line:** the Weeks ahead panel starts from your bank balance (update
  it right there; on a payday it asks whether that day's pay is already included) and reads
  each payday-to-payday week left to right: Pay, Total (last week's Left plus Pay), Bills
  (including savings transfers), Left, with short weeks in red. One plain sentence
  explains anything in this week's bills a bank app shows differently, like payments
  that haven't left the account yet. A Show menu picks how far ahead it reaches (4, 6,
  8 or 12 weeks), remembered per browser.
- **Everything on one screen:** beside the calendar, toggle panels (each remembered per
  browser) for the weeks ahead, pay links, paychecks (enter hours worked per person and week, which
  count as an estimate until then, or the exact take-home amount for a bonus, holiday pay
  or a short week; it opens on the next paycheck still to come and has its own week
  buttons), and the full bill list. Pop-up windows such as Add bill can be dragged by
  their title bar to see what's behind them.
- **Three payment states per due date:** Unpaid, *Processing* (payment sent, money still
  in the account), and Paid – cleared. On the calendar, Alt- or Ctrl-click (Option or ⌘ on
  a Mac) a bill to step it to the next state, with Shift to step back; the change shows
  instantly and is saved in order however fast you click.
- **Change one month without changing the rest:** from any day, give a single due date its
  own amount or move it to another day (up to 60 days away), or edit every date of the
  bill. A changed date is labelled, counts in the week it moved to, and has a "Back to
  usual" button. One-time bills are marked "1×".
- **Pay links:** save a bill's payment site once and the Pay links panel beside the calendar
  lists them all alphabetically, one click each. Only ordinary web addresses are accepted,
  and never with a login.
- **Paid history doesn't change:** a new amount or schedule applies to unpaid dates only.
  Dates already paid or processing keep their amount and day, so past weeks and the
  projections stay right.
- **The bank balance is what the bank shows:** the number you enter is used exactly as
  entered. Paid – cleared bills are ignored, since the bank has already taken them out;
  Unpaid and Processing bills come out of what's left each week. Bills marked paid after
  you entered the balance are listed with a reminder to update it, or a button to say the
  balance already includes them.
- **Month calendar:** each bill is a bar colored by status (red unpaid, dark red with "!"
  overdue, purple processing, grey once cleared), with its amount when the day has room.
  Paydays, an overdue count covering every month (with the total; one click jumps to the
  oldest overdue bill; an unpaid bill stays on it until it's paid or archived), the most urgent bills first on busy days, savings transfers in green,
  every bill due shown in its day (a busy day's row grows to fit), a panel listing a day's
  bills when you click it (set each one's status or edit it right there), and a phone layout with one colored stripe per bill. The Weeks
  ahead panel beside it (toggled, remembered per browser, and moved below the calendar
  on narrower windows) shows whole dollars with exact amounts on hover; choosing a week
  highlights its days on the grid. When paydays are two weeks apart its rows are called
  periods.
- **Autopay bills:** marked with a circular-arrows symbol everywhere they appear. Upcoming
  due dates show as *Scheduled* (a dashed purple outline); on the day it's due a payment
  turns to Processing (purple) and waits there until you confirm the money left, so autopay
  never shows as overdue.
- **Bill management:** from the Bills panel, add, edit, archive and restore bills, with the
  next due date and the schedule in plain English. Deleting asks for confirmation and
  offers archiving instead, since deletion also erases payment history.
- **Settings:** each person's pay (hourly or salary, withholding, usual hours, overtime,
  pay schedule) with a plain-English preview of the pay period; where the weeks start; and
  the light/dark/system appearance choice. A paystub calculator works out the withholding
  percentage exactly, and a banner points to Settings until setup is complete.
- **Weeks start on someone's payday:** the first person added sets it. When everyone is
  paid on the same days it's a single line; when paydays differ (say weekly and every other
  week), you pick whose payday the weeks follow, and the app recommends whoever is paid
  most often because that checks the balance every week. If that person's payday changes,
  the weeks and savings transfers follow; "Another day" sets one of your own.
- **Dark mode:** follows the system setting or a saved choice, with no flash on load.
- **Scales to big screens:** the calendar fills the window both ways on wide monitors, and
  text grows smoothly from 16px on a laptop to 26px on a 4K display, so nothing looks tiny.
- **Pay estimates:** hourly (with overtime calculated per workweek) or salary, a flat
  withholding rate, weekly or bi-weekly schedules, and the lag between the end of a pay
  period and payday.
- **Shared data:** one database for both people, so neither view goes stale.
- **Private sign-in:** each person has their own account (created from the command line;
  there is no public sign-up), stays signed in for 30 days, and can change their password
  or sign out from Settings.
- **Debt tracking** ([design](docs/DEBTS.md)): credit cards and loans, on the Debts & Savings tab. Each
  links to the bill that pays it, so marking that bill paid counts as a payment; the
  balance comes from monthly statements minus payments since (loans add estimated
  interest). Debts are listed in payoff order, with the reason for each place: cards
  with an annual fee first ("$95 fee posts in March; paying $747 a month clears it
  first"), then the smallest balance, or the highest APR. Add an extra amount per month
  to compare both orders' total interest, fees and debt-free month; the app suggests one
  from the weekly numbers (after bills and savings) that keeps every coming week at least
  $500 in the bank, or a one-time payment to the first debt. Each debt shows its
  payment, payoff month, interest over the next year, how much of a card's limit is in
  use, and warnings when a payment doesn't cover the interest or a statement is old. A
  History button lists every logged payment and statement balance, so a typo can be deleted.

- **Savings goals:** an emergency fund, a vacation, anything, each with an amount moved
  from checking every payday. That transfer appears on the calendar as a green bar on each
  payday and is included in each week's Bills, so it comes out of what's left like any other
  bill. Marking it moved adds it to the goal; each goal shows its balance, progress to an
  optional target, the month it gets there, and what each payday would need to be to hit
  a target date. Transfers always land on the day the weeks start on, so their schedule
  is locked; when paydays change spacing, the app asks whether to keep about the same
  going in each month (each transfer doubles or halves) or keep each transfer's amount.

**Planned**

- A balance history chart for each debt and savings goal

## Engineering highlights

- **Money is exact.** `Decimal` in Python and `NUMERIC(12,2)` in Postgres; the frontend
  adds display totals in whole cents (in JavaScript, `0.1 + 0.2` is
  `0.30000000000000004`).
- **Overtime is per workweek, as US wage law requires.** 45 + 35 hours in a bi-weekly
  period pays 5 overtime hours even though the total is exactly 80.
- **Schedules never drift.** Every due date is calculated from the bill's first due
  date, not from the previous one, so month-end clamping doesn't stick.
- **Payment statuses are stored only for due dates that change.** Everything else is
  generated from the schedule, so editing a bill's schedule doesn't strand old data.
- **Date bugs designed out:** `new Date("2026-11-06")` is UTC midnight, which is Nov 5
  in Pacific time (every bill would show a day early). The calendar uses whole-day
  arithmetic, so the daylight-saving change on Nov 1 can't skip or repeat a day. On the
  server, "today" comes from the household's time zone rather than the server clock, which
  is UTC when hosted and would otherwise flip to tomorrow every evening at 4 pm Pacific.
- **The database is the last line of defense.** CHECK constraints reject invalid data
  even if the API is bypassed, including a NULL edge case that a test caught (`NULL > 0`
  is NULL, which Postgres treats as passing).
- **Simultaneous edits are safe:** status writes use `INSERT ... ON CONFLICT` and save only
  what changed, so two people marking the same bill at once can't cause an error, and
  marking it paid can't undo an amount the other person just set.
- **Sign-in is built to resist the usual attacks.** Passwords are hashed with Argon2id;
  the session cookie is HttpOnly (page scripts can't read it) and SameSite (other sites
  can't use it); the database stores only a hash of each session token; five wrong
  passwords lock that email for 15 minutes; and unknown emails get the same answer and
  timing as wrong passwords. A test walks the API's route list and fails if any private
  route answers without a sign-in, so a new route can't be left open by accident.
- **Each screen loads in a fixed number of database queries,** however many bills, debts
  or goals there are (three for a calendar month). A test counts the queries, so a lookup
  that quietly runs once per bill fails the build.
- **Payoff math is simulated, not approximated.** Month by month: interest, a card's
  annual fee in its fee month, each debt's own payment, then freed-up money rolled into
  the next debt in order. A test pins down a non-obvious result: with two debts and no
  extra money, the payoff order changes nothing.
- **Accessible by default:** WCAG AA contrast in both themes, status shown by icon shape
  and text rather than color alone, and keyboard and screen-reader support throughout.

## Testing

800+ automated tests run in CI on every push.

- **Backend (pytest):** runs against a real Postgres, not an in-memory substitute. Each
  run rebuilds the schema by migrating down and back up, which tests the migrations in
  both directions, and every test is rolled back afterwards. Migrations that fill in
  data are tested too, by stepping back to the old schema, adding rows and upgrading. In
  CI, a missing test database fails the build rather than quietly skipping 100+ tests.
- **Frontend (Vitest + Testing Library):** components are queried by role and accessible
  name, the way a screen-reader user finds them. Date logic is tested in time zones from
  UTC−11 to UTC+14.
- **CI also checks** that the migrations match the models (`alembic check`) and that the
  production build succeeds.
- **Linting (`npm run lint`, also in CI):** ruff for Python (unused or undefined names,
  import order, common bug patterns); ESLint for unused code and React hook rules;
  stylelint for duplicated CSS selectors and properties; and knip for files, exports and
  packages nothing uses, so dead code can't pile up again.

## Tech stack

| Layer    | Tech                                                 |
| -------- | ---------------------------------------------------- |
| Backend  | Python 3.11+, FastAPI, SQLAlchemy 2, Pydantic        |
| Database | PostgreSQL 17 (Docker locally, Neon hosted), Alembic |
| Hosting  | Vercel (static site + Python function), Neon         |
| Frontend | React 19, Vite, React Router, TanStack Query         |
| Tests    | pytest, Vitest, Testing Library, GitHub Actions      |
| Lint     | ruff, ESLint, stylelint, knip                        |

```
backend/app/
  domain/     pure business logic: recurrence, pay, budget math (no database)
  services/   business rules that use the database
  routers/    thin HTTP layer
frontend/src/
  api/        API client and data hooks (TanStack Query)
  components/ shared pieces (modal, form fields) and per-feature components
  lib/        date, money, bill and pay helpers
  pages/      one component per screen
  test/       test setup and helpers
scripts/      cross-platform setup, dev, test, seed and account runners
docs/         deployment guide and screenshots
vercel.json   routes /api/* to the backend and everything else to the web app
```

## Running locally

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

### Commands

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

### Resetting the database

```bash
docker compose down -v    # deletes all local data
npm run setup
```

The container creates `bill_planner` for the app; `npm run setup` and `npm run dev`
create `bill_planner_test` for tests if it is missing. If Postgres won't start,
`docker compose logs db` shows why.

### Running one test suite

Database tests run against `TEST_DATABASE_URL`. Locally, if the database isn't running,
they are skipped and the reason is printed.

```bash
cd backend && .venv/Scripts/python -m pytest     # macOS/Linux: .venv/bin/python
cd frontend && npm test
```

### Schema changes

Run from `backend/` with the virtual environment's Python
(`.venv/Scripts/python` on Windows, `.venv/bin/python` on macOS/Linux):

```bash
python -m alembic revision --autogenerate -m "describe the change"   # review the generated file
python -m alembic upgrade head
python -m alembic check                                              # models and migrations agree
```

## Deploying

The app is built to run free on Vercel's Hobby plan with Neon Postgres: a private site for
the household and a public demo with sample data and a one-click sign-in.
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) walks through it. Details that matter in a
serverless setup:

- The backend uses Neon's connection pooler instead of its own pool, since short-lived
  function instances would each hold idle connections.
- CI applies migrations to both databases after the tests pass, using secrets that forks
  never see.
- The demo database is reseeded nightly by a scheduled workflow.
- The private site refuses to start if the demo's password-free sign-in is switched on.

## About this project

Built with AI pair-programming; I reviewed, tested, implemented fixes, and applied every change myself.

## License

[MIT](LICENSE) © 2026 Tia Marie Gordon
