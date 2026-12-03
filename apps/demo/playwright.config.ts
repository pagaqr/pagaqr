import { availableParallelism } from "node:os";
import type { PlaywrightTestConfig } from "@playwright/test";
import { assertTestTarget } from "../../test/setup/postgres.js";
import { workersFor } from "../../test/setup/execution-profiles.js";
import { sentinels } from "./e2e/support/environment.js";

sentinels(process.env["PAGAQR_E2E_RUN"] ?? "");
if (!assertTestTarget(process.env["DATABASE_URL"]).pathname.startsWith("/pagaqr_test_"))
  throw new Error("The demo browser tests need an isolated test database");

export default {
  testDir: "./e2e",
  forbidOnly: true,
  workers: workersFor("e2e", process.env, availableParallelism()),
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  use: { trace: "retain-on-failure", serviceWorkers: "block" },
  reporter: process.env["PAGAQR_CI_E2E_EVIDENCE_FILE"]
    ? [["line"], ["./e2e/support/ci-reporter.ts"]]
    : [["line"]],
} satisfies PlaywrightTestConfig;
