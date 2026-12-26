# Features

Everything the app does, in detail. For the short version, see the [README](../README.md).

## Bills

![Bills panel beside the calendar with plain-English schedules and next due dates](screenshots/bills-panel-light.png)

- **Recurring bills on any cycle:** common schedules are one choice (monthly, every 2 or
  4 weeks, every 30 days for a prescription, quarterly, yearly, one-time) and anything else
  is "Custom" (every N days, weeks or months). A bill due on the 31st lands on Feb 28, then
  back on Mar 31.
- **Three payment states per due date:** Unpaid, *Processing* (payment sent, money still
  in the account), and Paid – cleared. On the calendar, Alt- or Ctrl-click (Option or ⌘ on
  a Mac) a bill to step it to the next state, with Shift to step back; the change shows
  instantly and is saved in order however fast you click.
- **Autopay bills:** marked with a circular-arrows symbol everywhere they appear. Upcoming
  due dates show as *Scheduled* (a dashed purple outline); on the day it's due a payment
  turns to Processing (purple) and waits there until you confirm the money left, so autopay
  never shows as overdue.
- **Change one month without changing the rest:** from any day, give a single due date its
  own amount or move it to another day (up to 60 days away), or edit every date of the
  bill. A changed date is labelled, counts in the week it moved to, and has a "Back to
  usual" button. One-time bills are marked "1×".
- **Paid history doesn't change:** a new amount or schedule applies to unpaid dates only.
  Dates already paid or processing keep their amount and day, so past weeks and the
  projections stay right.
- **Pay links:** save a bill's payment site once and the Pay links panel beside the calendar
  lists them all alphabetically, one click each. Only ordinary web addresses are accepted,
  and never with a login.
- **Bill management:** from the Bills panel, add, edit, archive and restore bills, with the
  next due date and the schedule in plain English. Deleting asks for confirmation and
  offers archiving instead, since deletion also erases payment history.

## Calendar and weekly budget

![Calendar in dark mode with a chosen week highlighted and its paychecks beside it](screenshots/calendar-dark.png)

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
- **The bank balance is what the bank shows:** the number you enter is used exactly as
  entered. Paid – cleared bills are ignored, since the bank has already taken them out;
  Unpaid and Processing bills come out of what's left each week. Bills marked paid after
  you entered the balance are listed with a reminder to update it, or a button to say the
  balance already includes them.

<img src="screenshots/calendar-mobile.png" alt="The calendar at phone width, with the overdue bill flagged" width="300">

## Pay

![Settings: each person's pay, and the weeks starting on their shared Friday payday](screenshots/settings-light.png)

- **Pay estimates:** hourly (with overtime calculated per workweek) or salary, a flat
  withholding rate, weekly or bi-weekly schedules, and the lag between the end of a pay
  period and payday.
- **Weeks start on someone's payday:** the first person added sets it. When everyone is
  paid on the same days it's a single line; when paydays differ (say weekly and every other
  week), you pick whose payday the weeks follow, and the app recommends whoever is paid
  most often because that checks the balance every week. If that person's payday changes,
  the weeks and savings transfers follow; "Another day" sets one of your own.

## Debts and savings

![Debts tab: totals, two payoff orders compared with $100 extra a month, and the fee card first in line](screenshots/debts-light.png)

![Savings goals with what moves in each payday, progress to each target and when it gets there](screenshots/savings-light.png)

- **Debt tracking** ([design](DEBTS.md)): credit cards and loans, on the Debts & Savings tab. Each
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

## Accounts, settings and display

- **Private sign-in:** each person has their own account (created from the command line;
  there is no public sign-up), stays signed in for 30 days, and can change their password
  or sign out from Settings.
- **Shared data:** one database for both people, so neither view goes stale.
- **Settings:** each person's pay (hourly or salary, withholding, usual hours, overtime,
  pay schedule) with a plain-English preview of the pay period; where the weeks start; and
  the light/dark/system appearance choice. A paystub calculator works out the withholding
  percentage exactly, and a banner points to Settings until setup is complete.
- **Dark mode:** follows the system setting or a saved choice, with no flash on load.
- **Scales to big screens:** the calendar fills the window both ways on wide monitors, and
  text grows smoothly from 16px on a laptop to 26px on a 4K display, so nothing looks tiny.

## Planned

- A balance history chart for each debt and savings goal
