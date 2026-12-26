import { test as base, expect } from "@playwright/test";
import { runBackend } from "./environment";

/** Every test starts from fresh sample data, so none can depend on what another one left behind. */
export const test = base.extend<{ freshData: void }>({
  freshData: [
    async ({}, use) => {
      runBackend("app.seed", "--reset");
      await use();
    },
    { auto: true },
  ],
});

export { expect };
