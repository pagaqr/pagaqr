import { availableParallelism } from "node:os";
import type { PlaywrightTestConfig } from "@playwright/test";
import { assertTestTarget } from "../../test/setup/postgres.js";
import { workersFor } from "../../test/setup/execution-profiles.js";

const port = Number(process.env["PAGAQR_E2E_PORT"]);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("Run the demo browser tests through pnpm -C apps/demo e2e");
if (!assertTestTarget(process.env["DATABASE_URL"]).pathname.startsWith("/pagaqr_test_"))
  throw new Error("The demo browser tests need an isolated test database");
const baseURL = `http://127.0.0.1:${port}`;

export default {
  testDir: "./e2e",
  forbidOnly: true,
  workers: workersFor("e2e", process.env, availableParallelism()),
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  use: { baseURL, trace: "retain-on-failure" },
  reporter: process.env["PAGAQR_CI_E2E_EVIDENCE_FILE"]
    ? [["line"], ["./e2e/support/ci-reporter.ts"]]
    : [["line"]],
} satisfies PlaywrightTestConfig;
