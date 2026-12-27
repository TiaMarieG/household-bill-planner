import { billIn, openDay, setStatus } from "../calendar";
import { firstOfMonth } from "../dates";
import { SESSION_FILE } from "../environment";
import { expect, test } from "../fixtures";

/** Regression: marking a bill paid from a page opened earlier used to undo an amount the other person had just set. */
test("marking a bill paid keeps the amount someone else just changed", async ({ page: hers, browser }) => {
  const other = await browser.newContext({ storageState: SESSION_FILE });
  const his = await other.newPage();
  const dueDate = firstOfMonth(1);
  const herBill = billIn(await openDay(hers, dueDate), "Rent");
  const hisBill = billIn(await openDay(his, dueDate), "Rent");

  await hisBill.getByRole("button", { name: "Edit Rent", exact: true }).click();
  const form = his.getByRole("dialog", { name: "Edit Rent", exact: true });
  await form.getByLabel("Amount").fill("1500");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(hisBill).toContainText("$1,500.00");
  await expect(herBill, "her page has not heard about the change yet").toContainText("$1,450.00");

  await setStatus(herBill, "Paid – cleared");
  await expect(herBill).toContainText("$1,500.00");

  await his.reload();
  await expect(hisBill).toContainText("$1,500.00");
  await expect(hisBill.getByLabel("Paid – cleared")).toBeChecked();
  await other.close();
});
