import { type Locator } from "@playwright/test";
import { expect, test } from "../fixtures";

const NEXT_YEAR = new Date().getFullYear() + 1;
const CROWDED_DAY = `${NEXT_YEAR}-06-12`;
const EXTRA_BILLS = 12;

const SCREENS = [
  { name: "small laptop", width: 1366, height: 768 },
  { name: "desktop", width: 1920, height: 1080 },
  { name: "4K monitor", width: 3840, height: 2160 },
];

/**
 * Names of bills whose box reaches past their day's box. Measured before anything scrolls, because a test can scroll
 * a cut-off area that a person can't.
 */
function billsOutside(cell: Locator): Promise<string[]> {
  return cell.evaluate((node) => {
    const day = node.getBoundingClientRect();
    return [...node.querySelectorAll<HTMLElement>(".day-bill")]
      .filter((bill) => bill.getBoundingClientRect().top < day.top || bill.getBoundingClientRect().bottom > day.bottom)
      .map((bill) => bill.innerText);
  });
}

/** Whether the middle of an element is what someone would see and click there, not cut off or covered. */
async function isOnTop(element: Locator): Promise<boolean> {
  await element.scrollIntoViewIfNeeded();
  return element.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return hit !== null && node.contains(hit);
  });
}

/** Regression: on smaller monitors, a busy day's bills used to spill out of its box and out of view. */
for (const screen of SCREENS) {
  test(`every bill on a crowded day stays visible inside its day on a ${screen.name}`, async ({ page }) => {
    await page.setViewportSize(screen);
    for (let number = 1; number <= EXTRA_BILLS; number += 1) {
      const response = await page.request.post("/api/bills", {
        data: { name: `Crowded bill ${number}`, amount: "10.00", frequency: "once", anchor_date: CROWDED_DAY },
      });
      expect(response.status()).toBe(201);
    }

    await page.goto(`/?month=${CROWDED_DAY.slice(0, 7)}`);
    const cell = page.getByRole("cell").filter({ hasText: "Crowded bill 1" });
    const bills = cell.locator(".day-bill").filter({ hasText: "Crowded bill" });
    await expect(bills).toHaveCount(EXTRA_BILLS);

    expect(await billsOutside(cell)).toEqual([]);
    for (const bill of await bills.all()) {
      expect(await isOnTop(bill), `${await bill.innerText()} can be seen`).toBe(true);
    }
  });
}
