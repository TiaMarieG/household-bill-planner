# Engineering notes

Why the app is built the way it is, and how it is tested. For the short version, see the
[README](../README.md).

## Decisions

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
- **Accessible by default:** CI runs an automated WCAG AA scan (axe) on every page in both
  themes. Calendar days are exempt from one rule: they are announced as a summary rather than
  reading out every bill. Status is shown by icon shape
  and text rather than color alone, and controls work by keyboard with screen-reader labels.

## Testing

950+ automated tests run in CI on every push: about half backend, half frontend.

- **Backend (pytest):** runs against a real Postgres, not an in-memory substitute. Each
  run rebuilds the schema by migrating down and back up, which tests the migrations in
  both directions, and every test is rolled back afterwards. Migrations that fill in
  data are tested too, by stepping back to the old schema, adding rows and upgrading. In
  CI, a missing test database fails the build rather than quietly skipping hundreds of tests.
- **Frontend (Vitest + Testing Library):** components are queried by role and accessible
  name, the way a screen-reader user finds them.
- **Browser tests (Playwright):** run the production build with the real API and a real database in
  Chromium, Firefox and WebKit. Each test starts from fresh sample data. There are no retries, so
  a test that only passes sometimes fails the build instead of being hidden; a failure keeps a
  screenshot and a step-by-step trace. They cover what the other tests can't: component tests have
  no layout, so they missed a bug where a busy day's bills spilled out of view, and they can't
  show two people working from separate browsers. The rest follow everyday tasks: a new bill
  counts against the week until it's marked cleared, deleting asks first, and changing one
  month leaves the others alone. The bill and calendar tests were each checked by breaking the
  app on purpose and confirming that they fail.
- **The live demo** is checked after each deploy: CI waits for Vercel to finish that commit, then
  opens the site like a visitor and visits every page. This catches what tests before a deploy
  can't, such as a missing setting. It only reads, and it may retry, because it depends on the
  internet and a database that sleeps when idle.
- **CI also checks** that the migrations match the models (`alembic check`) and that the
  production build succeeds.
- **Linting (`npm run lint`, also in CI):** ruff for Python (unused or undefined names,
  import order, common bug patterns); ESLint for unused code and React hook rules;
  stylelint for duplicated CSS selectors and properties; and knip for files, exports and
  packages nothing uses, so dead code can't pile up again.

## Security checks

The **Security** workflow runs on each push to the default branch, on pull requests and every
Monday, because a package can become unsafe without any change here.

- **Package audits:** `npm audit` fails on high or critical advisories, including in development
  tools, and `pip-audit` fails on any. They'd have flagged a critical flaw in Vite's development
  server that was first found by running the audit by hand.
- **CodeQL** reads the Python, JavaScript, TypeScript and workflow code for security mistakes.
  Its findings go to the repository's private Security tab.
- **Locked versions:** `uv.lock` and the npm lockfiles pin every package to an exact version and
  checksum. What CI tested is what Vercel installs, and a release published an hour ago can't
  slip into a deployment.
- **Dependabot** opens pull requests with updates once a month: small ones grouped together,
  major versions on their own. New releases wait a week first, so a hijacked one
  has time to be noticed; security fixes don't wait.

They run apart from the main checks, so a new advisory in someone else's package can't block a
database migration.

## Hosting

The app runs on Vercel and Neon Postgres ([deployment guide](DEPLOYMENT.md)). Details that
matter in a serverless setup:

- The backend uses Neon's connection pooler instead of its own pool, since short-lived
  function instances would each hold idle connections.
- CI applies migrations to both databases after the tests pass, using secrets that forks
  never see.
- The demo database is reseeded nightly by a scheduled workflow.
- The private site refuses to start if the demo's password-free sign-in is switched on.

## Code layout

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
e2e/          browser tests (Playwright, TypeScript)
scripts/      cross-platform setup, dev, test, seed and account runners
docs/         features, engineering, development and deployment guides
vercel.json   routes /api/* to the backend and everything else to the web app
```
