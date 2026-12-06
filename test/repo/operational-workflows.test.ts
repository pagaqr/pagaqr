import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parse } from "yaml";

import { verifySupervisedPayment } from "../../tools/pey-contract.js";
import type { GatewayTransaction } from "../../packages/pagaqr/src/ports/outbound.js";

interface Job {
  environment?: string;
  permissions?: Record<string, string>;
  if?: string;
  steps?: { env?: Record<string, string>; run?: string; uses?: string }[];
}
function workflow(name: string): { on?: Record<string, unknown>; jobs?: Record<string, Job> } {
  const file = new URL("../../.github/workflows/" + name, import.meta.url);
  return existsSync(file) ? (parse(readFileSync(file, "utf8")) as ReturnType<typeof workflow>) : {};
}

test("ignores Vercel builds outside Production", () => {
  const config = JSON.parse(
    readFileSync(new URL("../../tools/pey-capture/vercel.json", import.meta.url), "utf8"),
  ) as Record<string, unknown>;
  expect(config["ignoreCommand"]).toBe('test "$VERCEL_ENV" != production');
  expect(config["crons"]).toEqual([{ path: "/api/capture-purge", schedule: "* * * * *" }]);
});

test("keeps the real pey contract behind its dedicated reviewer environment", () => {
  const definition = workflow("pey-contract.yml");
  expect(Object.keys(definition.on ?? {})).toEqual(["workflow_dispatch", "schedule"]);
  expect(Object.keys(definition.jobs ?? {})).toEqual(["real-contract"]);
  expect([...JSON.stringify(definition).matchAll(/secrets\./g)]).toHaveLength(2);
  const job = definition.jobs?.["real-contract"];
  expect(job?.environment).toBe("pey-contract");
  expect(job?.if).toContain("refs/heads/main");
  expect(job?.if).toContain("!github.event.repository.private");
  const secretSteps = job?.steps?.filter((step) =>
    Object.values(step.env ?? {}).some((value) => value.includes("secrets.")),
  );
  expect(secretSteps).toEqual([
    {
      name: "Check the supervised payment",
      run: "pnpm exec jiti tools/pey-contract.ts",
      env: {
        PEY_API_KEY: "${{ secrets.PEY_API_KEY }}",
        PEY_TEST_TRANSACTION_ID: "${{ secrets.PEY_TEST_TRANSACTION_ID }}",
      },
    },
  ]);
});

test("stages an exact tarball with limited OIDC and leaves publication to a reviewer", () => {
  const definition = workflow("release.yml");
  expect(Object.keys(definition.on ?? {})).toEqual(["workflow_dispatch"]);
  expect(definition.jobs?.["prepare"]?.permissions).toEqual({
    contents: "read",
    actions: "read",
  });
  const stage = definition.jobs?.["stage"];
  expect(stage?.environment).toBe("npm-staging");
  expect(stage?.permissions).toEqual({ "id-token": "write" });
  const commands = stage?.steps?.map(({ run }) => run ?? "").join("\n");
  expect(commands).toContain("npm stage publish");
  expect(commands).toContain("--provenance");
  expect(commands).not.toMatch(/\bnpm publish\b/);
});

test("builds the SDK before packing its public entrypoints", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../../packages/pagaqr/package.json", import.meta.url), "utf8"),
  ) as { scripts?: Record<string, string>; publishConfig?: unknown };
  expect(manifest.scripts?.["prepack"]).toBe("pnpm run build && node ../../tools/package-sbom.mjs");
  expect(manifest.publishConfig).toMatchObject({ access: "public", provenance: true });
});

test("requires a paid one-cent CoDi transaction for the protected contract", () => {
  const payment = {
    transactionId: "fixture-tx",
    status: "PAID",
    currency: "MXN",
    paymentMethod: "CODI",
    payableType: "API_CODI_QR",
    amount: "0.01",
    base: "1e-2",
  } satisfies GatewayTransaction;
  expect(() => verifySupervisedPayment(payment.transactionId, payment)).not.toThrow();
  for (const bad of [
    { status: "PENDING" },
    { transactionId: "another" },
    { currency: "USD" },
    { amount: "0.02" },
    { base: "0.009" },
    { paymentMethod: "SPEI" },
    { payableType: "other" },
  ]) {
    expect(() => verifySupervisedPayment(payment.transactionId, { ...payment, ...bad })).toThrow(
      "one-cent contract",
    );
  }
});

test("pins actions by commit in workflows with secrets or OIDC", () => {
  for (const name of ["pey-contract.yml", "release.yml"]) {
    const steps = Object.values(workflow(name).jobs ?? {}).flatMap((job) => job.steps ?? []);
    const actions = steps.flatMap((step) => (step.uses ? [step.uses] : []));
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(action).toMatch(/@[0-9a-f]{40}$/);
  }
});

test("uses the checked workflow run as release and installed Check evidence", () => {
  const steps = workflow("release.yml").jobs?.["prepare"]?.steps ?? [];
  const gate = steps.findIndex(({ run }) => run?.includes("node tools/release-gate.ts"));
  const pack = steps.findIndex(({ run }) => run?.includes("tools/public-pack.ts"));
  const download = steps.findIndex(({ run }) => run?.includes("gh run download"));
  expect(gate).toBeGreaterThanOrEqual(0);
  expect(pack).toBeGreaterThan(gate);
  expect(download).toBeGreaterThan(pack);
  expect(steps[download]?.run).toContain(".runId");
  expect(steps[download]?.run).toContain("pagaqr-release-gate.json");
  expect(steps.some(({ run }) => run?.includes('cp "$RUNNER_TEMP/pagaqr-release-gate.json"'))).toBe(true);
});

test("configures deployment events only through the main-branch operator workflow", () => {
  const deployment = workflow("deploy-verify.yml");
  const config = deployment.jobs?.["configure-events"];
  expect(deployment.on).toEqual({
    repository_dispatch: { types: ["vercel.deployment.ready", "pagaqr.vercel.configure"] },
  });
  expect(config?.if).toContain("github.event.action == 'pagaqr.vercel.configure'");
  expect(config?.if).toContain("refs/heads/main");
  expect(config?.permissions).toEqual({ contents: "read" });
  expect(config?.steps?.map(({ run }) => run)).toContain("node tools/vercel-settings.ts enable-dispatch");
  expect(deployment.jobs?.["verify"]?.if).toContain("github.event.action == 'vercel.deployment.ready'");
});

test("publishes failures from scheduled demo monitoring without granting the monitor issue access", () => {
  const monitor = workflow("production-monitor.yml");
  expect(Object.keys(monitor.on ?? {})).toEqual(["schedule", "repository_dispatch"]);
  expect(monitor.jobs?.["monitor"]?.permissions).toEqual({ contents: "read" });
  expect(monitor.jobs?.["monitor"]?.steps?.map(({ run }) => run)).toContain(
    "node tools/vercel-settings.ts monitor",
  );
  expect(monitor.jobs?.["report"]?.if).toContain("failure()");
  expect(monitor.jobs?.["report"]?.permissions).toEqual({ issues: "write" });
});

test("checks the approved checkout on the monitor schedule and reports a failure separately", () => {
  const monitor = workflow("production-monitor.yml");
  const checkout = monitor.jobs?.["checkout-assets"];
  const report = monitor.jobs?.["report"];
  expect(monitor.on?.["schedule"]).toEqual([{ cron: "17 */6 * * *" }]);
  expect(checkout?.if).toContain("vars.PAGAQR_CHECKOUT_ASSET_MONITOR == 'true'");
  expect(checkout?.permissions).toEqual({ contents: "read" });
  expect(checkout?.steps).toContainEqual(
    expect.objectContaining({
      run: "node tools/checkout-asset-inventory.ts monitor checkout-asset-inventory.json",
    }),
  );
  expect(checkout?.steps?.every((step) => !step.env)).toBe(true);
  expect(report?.if).toContain("needs.checkout-assets.result == 'failure'");
  expect(report).toMatchObject({ uses: "./.github/workflows/monitor-notify.yml" });
});

test("routes the manual synthetic exercise to an isolated issue rather than the live monitor", () => {
  const monitor = workflow("production-monitor.yml");
  const manual = workflow("production-monitor-exercise.yml");
  const exercise = manual.jobs?.["exercise"];
  for (const job of ["monitor", "checkout-assets"]) {
    expect(monitor.jobs?.[job]?.if).toContain("github.event_name == 'schedule'");
    expect(monitor.jobs?.[job]?.if).toContain("github.event_name == 'repository_dispatch'");
    expect(monitor.jobs?.[job]?.if).not.toContain("workflow_dispatch");
  }
  expect(Object.keys(manual.on ?? {})).toEqual(["workflow_dispatch"]);
  expect(exercise?.permissions).toEqual({ contents: "read" });
  expect(exercise?.steps).toContainEqual(
    expect.objectContaining({ run: "node tools/checkout-asset-inventory.ts exercise" }),
  );
  const report = manual.jobs?.["report-exercise"];
  expect(report?.if).toContain("needs.exercise.result == 'failure'");
  expect(report).toMatchObject({ uses: "./.github/workflows/monitor-notify.yml", with: { synthetic: true } });
  const publisher = workflow("monitor-notify.yml").jobs?.["publish-monitor-issue"];
  expect(publisher?.steps?.map(({ run }) => run).join("\n")).toContain("label='monitor-prueba'");
});
