import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parse } from "yaml";

import inventory from "../../tools/ci-contract-inventory.json" with { type: "json" };
import { expectedContractCases, requireContractCases } from "../../tools/ci-required.js";
import { requireActiveTable, requireMongoPrimary } from "../../tools/ci-service-probes.js";
import { workersFor } from "../setup/execution-profiles.js";

interface Job {
  name?: string;
  env?: Record<string, string>;
  strategy?: { matrix: { engine: string[]; node: string[] }; "fail-fast": boolean };
  outputs?: Record<string, string>;
  steps?: { run?: string }[];
  needs?: string[];
}

function jobs() {
  return (
    parse(readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8")) as {
      jobs: Record<string, Job>;
    }
  ).jobs;
}

test("runs exactly eight named service cells before the required gate", () => {
  const ci = jobs();
  expect(ci["contract"]?.strategy).toEqual({
    "fail-fast": false,
    matrix: { engine: ["postgres", "mysql", "mongodb", "dynamodb"], node: ["24.18.0", "26.14.0"] },
  });
  expect(ci["contract"]?.name).toBe("pagaqr-ci-contract-${{ matrix.engine }}-node-${{ matrix.node }}");
  expect(ci["contract"]?.steps?.some(({ run }) => run === "pnpm exec jiti tools/ci-contract.ts")).toBe(true);
  expect(ci["required"]?.needs).toContain("contract");
});

test("requires the explicit efficient profile for the service matrix", () => {
  const contract = jobs()["contract"];
  expect(contract?.env?.["TEST_PROFILE"]).toBe("eficiente");
  expect(contract?.env?.["VITEST_MAX_WORKERS"]).toBeUndefined();
});

test("requires an elected writable primary for MongoDB", () => {
  expect(() => requireMongoPrimary({ setName: "rs0", isWritablePrimary: true })).not.toThrow();
  expect(() => requireMongoPrimary({ setName: "rs0", isWritablePrimary: false })).toThrow("writable primary");
  expect(() => requireMongoPrimary({ isWritablePrimary: true })).toThrow("rs0");
});

test("requires DynamoDB Local to report an active table", () => {
  expect(() => requireActiveTable("ACTIVE")).not.toThrow();
  expect(() => requireActiveTable("CREATING")).toThrow("not ACTIVE");
  expect(() => requireActiveTable(undefined)).toThrow("not ACTIVE");
});

test("registers the PostgreSQL contract and derives matrix workers from execution profiles", () => {
  expect(inventory.engines.postgres.contract).toEqual([
    "postgres-integracion",
    "packages/postgres/test/integration/contract.test.ts",
  ]);
  const compose = parse(readFileSync(new URL("../../compose.yaml", import.meta.url), "utf8"), {
    logLevel: "silent",
  }) as {
    services: Record<string, { image?: string; extends?: { file: string; service: string } }>;
  };
  const cells = Object.entries(inventory.engines).flatMap(([engine, cell]) =>
    inventory.nodes.map((node) => [engine + "_" + node.split(".")[0], cell] as const),
  );
  expect(Object.keys(jobs()["contract"]?.outputs ?? {}).sort()).toEqual(cells.map(([key]) => key).sort());
  for (const [key, cell] of cells) {
    expect(jobs()["contract"]?.outputs?.[key]).toBe("${{ steps.evidence.outputs." + key + " }}");
    const service = compose.services[cell.service];
    if (service?.extends) {
      const base = parse(readFileSync(new URL("../../" + service.extends.file, import.meta.url), "utf8")) as {
        services: Record<string, { image: string }>;
      };
      expect(base.services[service.extends.service]?.image).toBe(cell.image);
    } else {
      expect(service?.image).toBe(cell.image);
    }
    expect(cell.workers).toBe(
      workersFor(cell.battery as Parameters<typeof workersFor>[0], { TEST_PROFILE: "eficiente" }, 64),
    );
  }
});

test("expects every registered persistence case once per factory of each contract cell", () => {
  const shared = readFileSync(
    new URL("../../packages/check/src/contracts/persistence/index.ts", import.meta.url),
    "utf8",
  ).match(/^\s*test\b/gm)?.length;
  expect(shared).toBeGreaterThan(0);
  for (const cell of [inventory.engines.postgres, inventory.engines.mysql]) {
    const file = cell.contract[1] ?? "";
    const factories = readFileSync(new URL("../../" + file, import.meta.url), "utf8").match(
      /describePersistenceContract\(/g,
    )?.length;
    expect(expectedContractCases(file)).toBe((shared ?? 0) * (factories ?? 0));
  }
  expect(expectedContractCases(inventory.engines.mysql.contract[1] ?? "")).toBe(
    expectedContractCases(inventory.engines.postgres.contract[1] ?? ""),
  );
});

test("rejects a contract cell that ran fewer or more cases than the registered suite", () => {
  const file = inventory.engines.mysql.contract[1] ?? "";
  const expected = expectedContractCases(file);
  expect(() => requireContractCases(expected, file)).not.toThrow();
  expect(() => requireContractCases(expected - 1, file)).toThrow("registered persistence contract");
  expect(() => requireContractCases(expected + 1, file)).toThrow("registered persistence contract");
});
