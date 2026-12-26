import { AxeBuilder } from "@axe-core/playwright";
import { type Page } from "@playwright/test";
import { expect, test } from "../fixtures";

const WCAG_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/**
 * WCAG AA problems on the page, one line per element. Calendar days are exempt from the rule that a button's spoken
 * name must contain its visible text: they are announced as a summary ("8 bills, $2,195.60, payday") on purpose,
 * and opening the day lists each bill.
 */
async function findProblems(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze();
  return violations.flatMap((rule) =>
    rule.nodes
      .filter((node) => !(rule.id === "label-content-name-mismatch" && node.html.includes("day-cell")))
      .map((node) => `${rule.id}: ${node.target.join(" ")}`)
  );
}

const SCREENS: { name: string; open: (page: Page) => Promise<void> }[] = [
  {
    name: "sign-in page",
    open: async (page) => {
      await page.context().clearCookies();
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    },
  },
  {
    name: "calendar with every panel open",
    open: async (page) => {
      await page.goto("/");
      for (const panel of ["Pay links", "Paychecks", "Bills"]) {
        await page.getByRole("button", { name: panel, exact: true }).click();
      }
      await expect(page.getByRole("region", { name: "Bills" }).getByRole("listitem").first()).toBeVisible();
    },
  },
  {
    name: "add bill window",
    open: async (page) => {
      await page.goto("/?open=bills");
      await page.getByRole("button", { name: "Add bill" }).click();
      await expect(page.getByRole("dialog", { name: "Add bill" })).toBeVisible();
    },
  },
  {
    name: "debts",
    open: async (page) => {
      await page.goto("/debts");
      await expect(page.getByRole("listitem", { name: "Rewards Visa" })).toBeVisible();
    },
  },
  {
    name: "savings",
    open: async (page) => {
      await page.goto("/debts?view=savings");
      await expect(page.getByRole("heading", { name: "Emergency fund" })).toBeVisible();
    },
  },
  {
    name: "settings",
    open: async (page) => {
      await page.goto("/settings");
      await expect(page.getByRole("heading", { name: "Alex" })).toBeVisible();
    },
  },
];

test.skip(({ browserName }) => browserName !== "chromium", "The rules read the page's code, so one browser is enough");

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`${colorScheme} mode`, () => {
    test.use({ colorScheme });

    for (const screen of SCREENS) {
      test(`${screen.name} has no WCAG AA violations`, async ({ page }) => {
        await screen.open(page);

        expect(await findProblems(page)).toEqual([]);
      });
    }
  });
}
