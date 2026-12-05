import type { PlaywrightTestConfig } from "@playwright/test";
import { sentinels } from "./e2e/support/environment.js";

sentinels(process.env["PAGAQR_E2E_RUN"] ?? "");

// One Compose stack serves every case, so they run one after another.
export default {
  testDir: "./e2e/compose",
  forbidOnly: true,
  workers: 1,
  fullyParallel: false,
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  use: { trace: "retain-on-failure", serviceWorkers: "block" },
  reporter: [["line"], ["./e2e/support/ci-reporter.ts"]],
} satisfies PlaywrightTestConfig;
