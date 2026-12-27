import { type Locator, type Page, expect } from "@playwright/test";

/** Open the calendar with one day's details showing, and return those details. */
export async function openDay(page: Page, date: string): Promise<Locator> {
  await page.goto(`/?month=${date.slice(0, 7)}&day=${date}`);
  const name = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const day = page.getByRole("dialog", { name });
  await expect(day.getByRole("listitem").first()).toBeVisible();
  return day;
}

/** One bill in a day's details. */
export function billIn(day: Locator, name: string): Locator {
  return day.getByRole("listitem").filter({ has: day.page().getByRole("group", { name: `Status of ${name}`, exact: true }) });
}

/** Choose a bill's status by clicking its label, which is the part a person sees. */
export async function setStatus(bill: Locator, status: "Unpaid" | "Processing" | "Paid – cleared"): Promise<void> {
  await bill.getByRole("group").getByText(status, { exact: true }).click();
}

/** This week's Bills and Left in the Weeks ahead panel, in whole cents. */
export async function thisWeek(page: Page): Promise<{ bills: number; left: number }> {
  const row = page.getByRole("region", { name: "Weeks ahead" }).getByRole("row").filter({ hasText: "This week" });
  const cents = async (column: number) => {
    const exact = await row.getByRole("cell").nth(column).locator("[title]").getAttribute("title");
    return Math.round(Number(exact!.replace("−", "-").replace(/[^\d.-]/g, "")) * 100);
  };
  return { bills: await cents(2), left: await cents(3) };
}
