import { defineConfig, devices } from "@playwright/test";
import { TIME_ZONE } from "./environment";

/**
 * A quick look at the live demo after each deploy. It only reads, so it never changes what a visitor sees. Unlike the
 * main tests, it crosses the internet to a database that may be asleep, so it waits longer and tries again.
 */
export default defineConfig({
  testDir: "./demo",
  outputDir: "./test-results",
  retries: 2,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "./demo-report" }]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.DEMO_URL ?? "https://household-bill-planner-demo.vercel.app",
    timezoneId: TIME_ZONE,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
