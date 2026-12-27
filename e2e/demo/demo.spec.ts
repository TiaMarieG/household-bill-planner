import { expect, test } from "@playwright/test";

test("the live demo opens in one click and every page loads", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await expect(page.getByText("Demo with sample data")).toBeVisible();
  await expect(page.locator(".day-bill").first()).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "This week" })).toBeVisible();

  await page.getByRole("link", { name: "Debts & Savings" }).click();
  await expect(page.getByRole("heading", { name: "Pay off in this order" })).toBeVisible();

  await page.getByRole("button", { name: "Savings", exact: true }).click();
  await expect(page.getByText("Total saved")).toBeVisible();

  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "People" })).toBeVisible();

  expect(errors).toEqual([]);
});
