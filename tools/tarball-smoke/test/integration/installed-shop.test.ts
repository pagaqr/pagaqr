import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempDisposableSync,
  readFileSync,
  realpathSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { parse } from "yaml";
import { testServerUrl } from "../../../../test/setup/postgres.js";
import {
  archiveFromDependency,
  assertArchiveHash,
  auditRegistry,
  pack,
  prepareShop,
  ROOT,
  run,
  sha,
} from "../support/installed-shop.js";

const VERIFY = "npm exec --offline -- pagaqr-check verify --root . --json";
const MUTATE = "npm exec --offline -- pagaqr-check mutate --root . --json";
const CHECK_IDS = [
  "authenticated-payment-query",
  "exact-order-cents",
  "parameterized-order-lookup",
  "unique-order-confirmation",
];
const ENTRIES = [
  "pagaqr",
  "pagaqr/app",
  "pagaqr/fetch",
  "pagaqr/pey",
  "@pagaqr/postgres",
  "@pagaqr/check/cli",
  "@pagaqr/check/contracts/persistence",
  "@pagaqr/check/pey-mock",
];
type Shop = ReturnType<typeof prepareShop>;
type Lock = { packages: Record<string, { resolved?: string; integrity?: string }> };

let scratch: ReturnType<typeof mkdtempDisposableSync> | undefined;
let development: Shop;
let production: Shop;
let env: NodeJS.ProcessEnv;

function json<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

beforeAll(() => {
  env = { ...process.env, PAGAQR_TEST_DATABASE_URL: testServerUrl().href };
  delete env.NODE_PATH;
  delete env.NODE_OPTIONS;
  scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-shop-"));
  const archives = pack(scratch.path);
  development = prepareShop(scratch.path, "development", archives, env);
  production = prepareShop(scratch.path, "production", archives, env);
}, 240_000);

// Removing an installed shop (its node_modules included) takes well over the default hook timeout on Windows.
afterAll(() => scratch?.remove(), 120_000);

test("loads the SDK and Check from installed tarballs only", () => {
  expect(() => archiveFromDependency(development.store, "file:../archives/workspace-source")).toThrow(
    "The store only installs local tarballs",
  );
  expect(() => archiveFromDependency(development.store, "link:../workspace/pagaqr")).toThrow(
    "The store only installs local tarballs",
  );
  const changed = join(development.store, "changed.tgz");
  const sdk = development.packageFiles.find(({ id }) => id === "pagaqr");
  if (!sdk) throw new Error("The development store is missing the SDK archive");
  writeFileSync(changed, Buffer.concat([readFileSync(sdk.file), Buffer.from([0])]));
  expect(() => assertArchiveHash(changed, sdk.sha256)).toThrow("SHA-256 mismatch");

  for (const { store, packageFiles } of [development, production]) {
    expect(store).toBe(realpathSync.native(store));
    const { packages } = json<Lock>(join(store, "package-lock.json"));
    for (const { id, file, sha256, declaration } of packageFiles) {
      assertArchiveHash(file, sha256);
      const directory = join(store, "node_modules", id);
      expect(packages[`node_modules/${id}`], id).toMatchObject({
        resolved: declaration,
        integrity: "sha512-" + sha(file, "sha512", "base64"),
      });
      expect(realpathSync(directory), id).toBe(directory.replaceAll("/", sep));
      expect(json<{ license: string }>(join(directory, "package.json")).license, id).toBe("Apache-2.0");
      expect(readFileSync(join(directory, "LICENSE")), id).toEqual(readFileSync(join(ROOT, "LICENSE")));
      const paths = readdirSync(directory, { recursive: true, encoding: "utf8" });
      expect(paths.join("\n")).not.toMatch(/pey-capture|(?:^|[\\/])temp(?:[\\/]|$)|\.env(?:\.|$)/m);
    }
  }
  const source =
    'import {fileURLToPath} from "node:url"; import {realpathSync} from "node:fs";' +
    "for(const id of process.argv.slice(1)) console.log(realpathSync(fileURLToPath(import.meta.resolve(id))));";
  const resolved = execFileSync(process.execPath, ["--input-type=module", "-e", source, ...ENTRIES], {
    cwd: development.store,
    env,
    encoding: "utf8",
    windowsHide: true,
  })
    .trim()
    .split(/\r?\n/);
  expect(resolved).toHaveLength(ENTRIES.length);
  for (const [i, entry] of ENTRIES.entries()) {
    const id = entry.startsWith("@") ? entry.split("/").slice(0, 2).join("/") : "pagaqr";
    expect(resolved[i], entry).toContain(join(development.store, "node_modules", id, "dist") + sep);
  }
});

test("migrates and passes the persistence contract using installed packages", () => {
  const { store } = development;
  const file = "contract-report.json";
  let failure: Error | undefined;
  try {
    run(
      "npm exec --offline -- vitest run tests/persistence.test.mjs --reporter=json --outputFile=" + file,
      store,
      env,
    );
  } catch (cause) {
    if (!existsSync(join(store, file))) throw cause;
    failure = cause instanceof Error ? cause : new Error("Installed contract runner failed", { cause });
  }
  const report = json<{
    numTotalTests: number;
    numPassedTests: number;
    testResults: { assertionResults: { title: string; status: string; failureMessages?: string[] }[] }[];
  }>(join(store, file));
  const cases = report.testResults.flatMap((suite) => suite.assertionResults);
  const migration = cases.find(
    ({ title }) => title === "applies every shipped migration using the installed adapter",
  );
  expect(migration?.status, migration?.failureMessages?.join("\n")).toBe("passed");
  if (failure !== undefined) throw failure;
  expect(report.numTotalTests).toBeGreaterThanOrEqual(17);
  expect(report.numPassedTests).toBe(report.numTotalTests);
  expect(cases).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        title: "applies a notice once, with the confirmation and the fulfillment order",
        status: "passed",
      }),
    ]),
  );
  console.info(`Installed PostgreSQL: ${report.numPassedTests} passed (migrations and persistence contract)`);
}, 125_000);

test("verifies and detects every shipped control through installed Check", () => {
  const { store } = development;
  const workflow = parse(readFileSync(join(store, ".github/workflows/pagaqr-check.yml"), "utf8")) as {
    jobs: { verify: { steps: { run?: string }[] } };
  };
  expect(workflow.jobs.verify.steps.map(({ run }) => run)).toEqual(expect.arrayContaining([VERIFY, MUTATE]));
  expect(
    existsSync(
      join(store, "node_modules", ".bin", process.platform === "win32" ? "pagaqr-check.cmd" : "pagaqr-check"),
    ),
  ).toBe(true);
  const results = [];
  for (const [command, kind, status] of [
    [VERIFY, "verify", "passed"],
    [MUTATE, "mutate", "detected"],
  ] as const) {
    const execution = spawnSync(command, {
      cwd: store,
      env,
      shell: true,
      windowsHide: true,
      encoding: "utf8",
      timeout: 120_000,
    });
    expect(execution.status, execution.stdout + execution.stderr).toBe(0);
    const report = JSON.parse(execution.stdout) as {
      command: string;
      ok: boolean;
      manifestSha256: string;
      sourceRevision?: string;
      controlCount: number;
      controls: {
        id: string;
        status: string;
        executedTests: number;
        hashes?: { path: string; before: string; restored: string }[];
      }[];
    };
    expect(report).toMatchObject({ command: kind, ok: true, controlCount: CHECK_IDS.length });
    expect(report.controls.map(({ id }) => id).sort()).toEqual(CHECK_IDS);
    if (env["GITHUB_SHA"]) expect(report.sourceRevision).toBe(env["GITHUB_SHA"]);
    for (const control of report.controls) {
      expect(control).toMatchObject({ status, executedTests: 1 });
      if (kind === "mutate") {
        expect(control.hashes?.length).toBeGreaterThan(0);
        for (const hash of control.hashes ?? []) {
          expect(hash.before).toMatch(/^[a-f0-9]{64}$/);
          expect(hash.restored).toBe(hash.before);
        }
      }
    }
    const { command: action, manifestSha256, sourceRevision } = report;
    results.push({
      command: action,
      manifestSha256,
      sourceRevision,
      controls: report.controls.map(({ id, status: outcome, executedTests, hashes }) => ({
        id,
        status: outcome,
        executedTests,
        hashes,
      })),
    });
  }
  const destination = env["PAGAQR_CHECK_REPORT_FILE"];
  if (destination) writeFileSync(destination, JSON.stringify(results, null, 2) + "\n");
  console.info("Installed Check: four controls passed and four attributed mutations restored");
}, 240_000);

test("installs only the PostgreSQL runtime in production and verifies registry signatures", () => {
  const { store } = production;
  const runtime = json<{
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
    peerDependencies?: unknown;
    optionalDependencies?: unknown;
  }>(join(store, "package.json"));
  expect(Object.keys(runtime.dependencies).sort()).toEqual(["@pagaqr/postgres", "pagaqr", "pg"]);
  expect(runtime.devDependencies).toEqual({});
  expect(runtime.optionalDependencies).toBeUndefined();
  expect(runtime.peerDependencies).toBeUndefined();
  const installed = run("npm ls --all --omit=dev --parseable", store, env).trim().split(/\r?\n/);
  expect(installed).toContain(join(store, "node_modules", "pg"));
  expect(installed.join("\n")).not.toMatch(
    /[\\/](?:check|vitest|typescript|mysql2|mongodb|client-dynamodb)(?:[\\/]|$)/m,
  );
  for (const shop of [development, production]) {
    const manifest = join(shop.store, "package.json");
    const original = readFileSync(manifest);
    const { packages } = json<Lock>(join(shop.store, "package-lock.json"));
    const registryPackages = Object.entries(packages).filter(
      ([path, entry]) =>
        entry.resolved?.startsWith("https://") && existsSync(join(shop.store, path, "package.json")),
    );
    expect(registryPackages.length).toBeGreaterThan(0);
    const signatures = auditRegistry(shop, env);
    const signed = /\b(\d+) packages? (?:have|has a) verified registry signatures?\b/.exec(signatures)?.[1];
    expect(Number(signed), signatures).toBe(registryPackages.length);
    expect(readFileSync(manifest)).toEqual(original);
    console.info(signatures.trim());
  }
}, 250_000);
