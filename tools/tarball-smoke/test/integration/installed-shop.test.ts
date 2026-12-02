import { execFileSync } from "node:child_process";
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
const PAYMENT = "confirms the synthetic order once after two authenticated deliveries";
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

function writeJson(file: string, value: unknown): void {
  writeFileSync(file, JSON.stringify(value));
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

afterAll(() => scratch?.remove());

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
    const { packages } = json<Lock>(join(store, "package-lock.json"));
    for (const { id, file, sha256, declaration } of packageFiles) {
      assertArchiveHash(file, sha256);
      const directory = join(realpathSync(store), "node_modules", id);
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
    expect(resolved[i], entry).toContain(
      join(realpathSync(development.store), "node_modules", id, "dist") + sep,
    );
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
    ({ title }) => title === "applies both shipped migrations using the installed adapter",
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

test("confirms one order through the workflow command and installed Check", () => {
  const { store } = development;
  const workflow = parse(readFileSync(join(store, ".github/workflows/pagaqr-check.yml"), "utf8")) as {
    jobs: { verify: { steps: { name?: string; run?: string }[] } };
  };
  const command = workflow.jobs.verify.steps.find(({ name }) => name === "Verify installed Check")?.run;
  expect(command).toBe(VERIFY);
  if (command !== VERIFY) throw new Error("The store workflow must invoke the installed Check binary");
  expect(
    existsSync(
      join(store, "node_modules", ".bin", process.platform === "win32" ? "pagaqr-check.cmd" : "pagaqr-check"),
    ),
  ).toBe(true);
  const path = "tests/payment.test.mjs";
  const mutant = "payment-mutant.json";
  writeJson(join(store, mutant), {
    files: ["package.json", "vitest.config.mjs", path, "tests/database.mjs", "tests/shop.mjs"],
    edits: [{ path: "tests/shop.mjs", before: "total: money(15_000)", after: "total: money(15_001)" }],
  });
  const id = "confirm-synthetic-order-once";
  writeJson(join(store, "pagaqr.inventory.json"), { requiredControls: [id], artifacts: [path, mutant] });
  writeJson(join(store, "pagaqr.check.json"), {
    version: 1,
    controls: [
      {
        id,
        references: ["CWE-362"],
        test: { path, name: PAYMENT, sha256: sha(join(store, path)) },
        mutant: { path: mutant, sha256: sha(join(store, mutant)) },
      },
    ],
  });
  const report = JSON.parse(run(command, store, env)) as unknown;
  expect(report).toMatchObject({
    command: "verify",
    ok: true,
    controlCount: 1,
    controls: [{ id, status: "passed", executedTests: 1, test: { path, name: PAYMENT } }],
  });
}, 125_000);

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
