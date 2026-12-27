# Household Bill Planner

[![CI](https://github.com/TiaMarieG/household-bill-planner/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/TiaMarieG/household-bill-planner/actions/workflows/ci.yml)

A full-stack bill planner for a two-income household. It answers the question that matters
on payday: **after this week's bills, what's left?**

**[Try the live demo](https://household-bill-planner-demo.vercel.app)**: one click, no sign-up,
sample data only.

![Calendar of bills beside the weeks ahead: bank balance, then each week's pay, bills and what's left](docs/screenshots/calendar-light.png)

I built it for my own household, and we use it every day. My husband is the client: his
feedback drives what gets built, changed and removed.

## What it does

- **Projects the bank balance** week by week, payday to payday, up to 12 weeks ahead.
- **Handles real bill schedules:** monthly, every 4 weeks, every 30 days, one-time, autopay,
  and one-off changes to a single due date.
- **Estimates take-home pay** from hours worked, including overtime, for each person.
- **Plans debt payoff** by comparing two payoff orders on interest, fees and debt-free date.
- **Tracks savings goals** funded from each paycheck.

[See every feature, with screenshots](docs/FEATURES.md)

## Tech stack

| Area     | Tools                                                      |
| -------- | ---------------------------------------------------------- |
| Frontend | React 19, Vite, TanStack Query, React Router               |
| Backend  | Python, FastAPI, SQLAlchemy 2, Pydantic, Alembic           |
| Database | PostgreSQL (Docker locally, Neon hosted)                   |
| Testing  | pytest, Vitest, Testing Library, Playwright, axe           |
| Delivery | GitHub Actions, Vercel; ruff, ESLint, stylelint and knip   |
| Security | CodeQL, Dependabot, npm audit, pip-audit                   |

## Engineering highlights

**Correctness**

- Money is exact: `Decimal` in Python and `NUMERIC` in PostgreSQL, never floating point.
- Due dates are calculated from the first one, so a bill due on the 31st lands on Feb 28 and
  then returns to Mar 31 ([recurrence.py](backend/app/domain/recurrence.py)).
- Marking a bill paid can't undo an amount the other person just changed.

**Testing**

- 950+ automated tests run on every push, with the backend tested against a real PostgreSQL
  database rather than a stand-in.
- Playwright runs the whole app in Chromium, Firefox and WebKit, including two people editing the
  same bill ([latest report](https://tiamarieg.github.io/household-bill-planner/)).
- Every run migrates the database down and back up, so migrations are tested in both
  directions.
- One test fails if any private API route answers without a sign-in. Another fails if
  adding bills, debts or goals makes a page run more database queries.

**Operations**

- CI lints, tests and builds, then migrates the hosted databases only if everything passed.
- Every Python and npm package is locked to an exact version, so the site runs the versions CI
  tested.
- CodeQL scans the code, and every package is checked for known vulnerabilities, on each push and
  weekly.
- After each deploy, CI opens the live demo and checks that every page loads.
- The private site and the public demo run from the same code with separate databases, and
  the demo's data resets every night.
- The private site refuses to start if the demo's password-free sign-in is switched on.

**Accessibility**

- Bill status is shown by icon and text as well as color, and CI scans every page against
  WCAG AA (axe) in light and dark mode.

[Read the reasoning behind these decisions](docs/ENGINEERING.md)

## Run it locally

You need Docker Desktop (running), Python 3.11+ and Node.js 22.22+ or 24.15+.

```bash
npm run setup    # once: installs packages and prepares the database
npm run seed     # sample data, and a demo sign-in it prints
npm run dev      # starts everything at http://localhost:5173
```

[Commands, accounts, tests and troubleshooting](docs/DEVELOPMENT.md)

## More documentation

- [Features](docs/FEATURES.md): everything the app does, in detail
- [Engineering notes](docs/ENGINEERING.md): design decisions, testing and code layout
- [Debt tracking](docs/DEBTS.md): the design behind the payoff math
- [Development](docs/DEVELOPMENT.md) and [deployment](docs/DEPLOYMENT.md) guides

## About this project

Built with AI pair-programming; I reviewed, tested, implemented fixes, and applied every
change myself. The repository contains no real financial data.

[MIT License](LICENSE) © 2026 Tia Marie Gordon
