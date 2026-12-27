import { billIn, openDay, setStatus, thisWeek } from "../calendar";
import { firstOfMonth, today } from "../dates";
import { expect, test } from "../fixtures";

test("a new bill counts against this week until it is marked cleared", async ({ page }) => {
  await page.goto("/?open=bills");
  await expect(page.getByRole("row").filter({ hasText: "This week" })).toBeVisible();
  const before = await thisWeek(page);
  const owed = { bills: before.bills + 120_00, left: before.left - 120_00 };

  await page.getByRole("button", { name: "Add bill" }).click();
  const form = page.getByRole("dialog", { name: "Add bill" });
  await form.getByLabel("Name").fill("Dog license");
  await form.getByLabel("Amount").fill("120");
  await form.getByLabel("Repeats").selectOption("Doesn't repeat");
  await form.getByLabel("Due date").fill(today());
  await form.getByRole("button", { name: "Add bill" }).click();
  await expect(form).toBeHidden();
  await expect.poll(() => thisWeek(page)).toEqual(owed);

  const bill = billIn(await openDay(page, today()), "Dog license");
  await setStatus(bill, "Processing");
  await expect(bill.locator(".state-badge")).toHaveText("Processing");
  await expect(page.getByText(/hasn't left your bank account yet/)).toBeVisible();
  expect(await thisWeek(page)).toEqual(owed);

  await setStatus(bill, "Paid – cleared");
  await expect.poll(() => thisWeek(page)).toEqual(before);
});

test("deleting a bill asks first, then removes it everywhere", async ({ page }) => {
  await page.goto(`/?month=${firstOfMonth(1).slice(0, 7)}&open=bills`);
  const panel = page.getByRole("region", { name: "Bills" });
  const row = panel.getByRole("listitem", { name: "Gym" });
  const onCalendar = page.locator(".day-bill").filter({ hasText: "Gym" });
  await expect(onCalendar).not.toHaveCount(0);

  await row.getByRole("button", { name: "Delete Gym" }).click();
  const question = page.getByRole("dialog", { name: "Delete Gym?" });
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toBeHidden();
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: "Delete Gym" }).click();
  await question.getByRole("button", { name: "Delete permanently" }).click();
  await expect(row).toHaveCount(0);
  await expect(onCalendar).toHaveCount(0);
});

test("changing one month's amount leaves the next month alone", async ({ page }) => {
  const changed = billIn(await openDay(page, firstOfMonth(1)), "Rent");
  await expect(changed).toContainText("$1,450.00");

  await changed.getByRole("button", { name: "Edit Rent", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Edit Rent", exact: true });
  await expect(form.getByLabel("Only this date")).toBeChecked();
  await form.getByLabel("Amount").fill("1500");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(changed).toContainText("$1,500.00");
  await expect(changed).toContainText("One-off amount");

  const next = billIn(await openDay(page, firstOfMonth(2)), "Rent");
  await expect(next).toContainText("$1,450.00");
  await expect(next).not.toContainText("One-off amount");
});
