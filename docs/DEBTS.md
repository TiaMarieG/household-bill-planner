# Debt tracking

How the Debts feature works and why it was built this way. Credit cards and loans are
tracked alongside the bills that pay them, and the app suggests which debt to pay off
first.

## Decisions

| Question | Decision | Why |
|---|---|---|
| How debts relate to bills | A debt can link to the bill that pays it | No double entry: marking that bill Paid – cleared counts as a payment |
| Where the balance comes from | The latest statement, entered monthly | Statements are the truth; the app estimates in between |
| Whose debt | Not tracked | Everything is the household's |
| Payoff order | Fee cards first, then **smallest balance** (default) or **highest APR** | Clear and close cards with an annual fee before the fee posts |
| Promo (0%) APRs | Not in v1 | None today; easy to add later |
| Where it lives | Its own Debts tab | Debt is a months-to-years view; the calendar is about this week's cash |

## What is stored

- **Debt:** name, kind (credit card or loan), APR. Cards can add an annual fee with the
  month it posts, and a credit limit. Optional: original balance (for a progress bar),
  the linked bill, the date payments start (a student loan in its grace period), and the
  dates it was paid off and closed. No account numbers are ever stored.
- **Statement balance:** amount and date, one per statement, kept as history.
- **Extra payment:** amount and date, for lump sums or a debt with no bill.

The database enforces the rules too: APR between 0 and 100, a fee always has a month,
loans can't have a fee or credit limit, and a bill can pay only one debt.

## Today's balance

The newest statement, minus payments recorded after it was entered:

- the linked bill's due dates marked Paid – cleared after the statement (using a one-off
  amount if the bill has one), and
- extra payments logged after the statement.

Loans also add interest since the statement, estimated as
`statement × APR ÷ 365 × days` and shown as "≈". Cards don't, because new purchases
aren't tracked; their balance reads "statement minus payments since". A statement older
than 45 days is flagged.

Entering a new statement starts the count again, the same rule the bank balance uses: log
payments as they happen, and the next statement replaces the estimate.

## Projections

- **Monthly payment:** the linked bill's amount averaged per month (every 2 weeks ×
  52 ÷ 12 ÷ 2, and so on). No bill, or an archived or one-time bill, means no payment.
- **Payoff date and interest:** a month-by-month simulation. Each month interest is
  added at APR ÷ 12, a card's annual fee is added in its fee month while it still has a
  balance, then the payment is applied. A debt whose payment never covers its interest
  is flagged as never paying off.
- **Clearing a fee card before its fee:** the monthly payment that pays the balance off in
  the months left before the fee month (the standard loan payment formula).

## Payoff order

1. Cards with an annual fee, soonest fee first.
2. Everything else, by smallest balance (default) or highest APR.
3. Debts not yet in repayment, last.

Both orders are simulated together: every debt gets its own payment, and money freed by a
paid-off debt, plus any extra per month, goes to the first unpaid debt in the order. A
paid-off card is assumed closed, so its fee stops. The overview reports total interest,
total fees, each debt's payoff month and the debt-free date for both orders.

**Why extra money matters:** with no extra, each debt is paid only by its own payment
until one is paid off. With two debts, or when the first payoffs come late, both orders
can end up identical. Adding even $100 a month makes the difference between them visible,
so the Debts tab has an "Extra per month" box (remembered in each browser) and says when
the two orders come out the same.

## The Debts tab

- Totals: total debt, monthly payments, interest and annual fees over the next 12 months.
- Payoff order: the two orders side by side (interest, fees, debt-free month), the extra
  amount, and one line saying which order saves more, or why they match.
- Debts in the chosen order, each with its place and reason, today's balance and how it
  was worked out, payment, payoff month in the chosen plan, interest over the next year,
  annual fee, limit in use, a progress bar for loans with an original amount, warnings,
  and actions: Update balance, Log payment, History, Edit, Paid off, Delete.
- History: logged payments and statement balances, each with a Delete button for fixing a
  mistake. Deleting the current statement brings back the one before it, and payments logged
  since that one count again. The last statement can't be deleted.
- Marking a card paid off asks whether to keep it open or close it, and mentions that
  closing can lower credit scores for a while. Paid-off debts move to their own list,
  where a card can be closed later or a debt reopened.

## API

All under `/api/debts`, signed-in only.

| Method | Path | Purpose |
|---|---|---|
| GET | `/overview?extra=` | Open debts with today's status, totals, both orders, paid-off debts |
| POST | `/` | Add a debt with its latest statement balance |
| PATCH, DELETE | `/{id}` | Change (including paid off / closed), delete |
| GET, POST | `/{id}/balances` | Statement history, add a statement |
| DELETE | `/{id}/balances/{balance_id}` | Remove a mistake (not the last one) |
| GET, POST | `/{id}/payments` | Extra payments, log one |
| DELETE | `/{id}/payments/{payment_id}` | Remove a mistake |

## Suggested extra

The weekly projection on the calendar already takes out bills and savings transfers, so its
"Left" for each coming week (13 weeks ahead) is the projected bank balance.
From that, with $500 always left in the bank:

- **One-time:** the lowest projected balance minus $500, offered as a payment to the first
  debt in the order. If any week dips under $500, nothing is suggested.
- **Monthly:** the most that can go every month, spread over the weeks, so the payments made
  by each week still leave that week at $500 or more. It fills the Extra per month box.

Both round down to whole dollars and are alternatives: paying one leaves less room for the
other. They're only as good as the projection: paychecks still on usual hours are
estimates, and a yearly bill more than 13 weeks out isn't in it yet.

## Not yet

- A balance history chart.
- Promo APRs and balance transfers.
- Variable-rate loans (the APR can be edited by hand when it changes).
