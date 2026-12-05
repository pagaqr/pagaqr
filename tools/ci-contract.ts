import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, mkdtempDisposableSync, readFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { resolveProfile, workersFor } from "../test/setup/execution-profiles.js";
import { requireContractCases } from "./ci-required.js";
import { FIXTURE_PASSWORD, probeDynamo, probeMongo, probeMysql, probePostgres } from "./ci-service-probes.js";
import inventory from "./ci-contract-inventory.json" with { type: "json" };

const probes = { postgres: probePostgres, mysql: probeMysql, mongodb: probeMongo, dynamodb: probeDynamo };
type Engine = keyof typeof probes;
const cwd = fileURLToPath(new URL("../", import.meta.url));

function pnpm(args: string[], env: NodeJS.ProcessEnv): void {
  const launcher = process.env["npm_execpath"];
  if (!launcher) throw new Error("Run the matrix through pnpm");
  const options = { cwd, env, stdio: "inherit" as const, windowsHide: true, timeout: 240_000 };
  if (/\.[cm]?js$/i.test(launcher)) execFileSync(process.execPath, [launcher, ...args], options);
  else execFileSync(launcher, args, { ...options, shell: /\.cmd$/i.test(launcher) });
}

function runSuite(
  engine: Engine,
  contract: string[] | null,
  port: number,
  workers: number,
  sha: string,
): number {
  if (contract === null) return 0;
  const [project, testFile] = contract;
  if (!project || !testFile || contract.length !== 2) throw new Error("Invalid registered contract");
  using scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-ci-evidence-"));
  const file = join(scratch.path, "suite.json");
  const local = `pagaqr:${FIXTURE_PASSWORD}@127.0.0.1:${String(port)}`;
  const database = {
    postgres: { PAGAQR_TEST_DATABASE_URL: `postgres://${local}/pagaqr_test` },
    mysql: { PAGAQR_TEST_MYSQL_URL: `mysql://${local}/pagaqr_test` },
    mongodb: {
      PAGAQR_TEST_MONGODB_URL: `mongodb://${local}/pagaqr_test?authSource=admin&directConnection=true&replicaSet=rs0`,
    },
    dynamodb: { PAGAQR_TEST_DYNAMODB_ENDPOINT: `http://127.0.0.1:${String(port)}` },
  };
  pnpm(
    [
      "exec",
      "vitest",
      "run",
      "--project",
      project,
      testFile,
      "--reporter=default",
      "--reporter=./test/setup/ci-evidence.ts",
    ],
    {
      ...process.env,
      ...database[engine],
      PAGAQR_CI_EVIDENCE_FILE: file,
    },
  );
  const report = JSON.parse(readFileSync(file, "utf8")) as {
    sha?: string;
    status?: string;
    node?: string;
    batteries?: { name: string; count: number; workers: number }[];
  };
  const row = report.batteries?.[0];
  if (
    report.sha !== sha ||
    report.status !== "success" ||
    report.node !== process.versions.node ||
    report.batteries?.length !== 1 ||
    row?.name !== project ||
    row.workers !== workers ||
    !Number.isSafeInteger(row.count)
  ) {
    throw new Error("Missing verified matrix contract evidence");
  }
  requireContractCases(row.count, testFile);
  return row.count;
}

async function run(engine: Engine) {
  const cell = inventory.engines[engine];
  const node = process.versions.node;
  if (!inventory.nodes.includes(node)) throw new Error("Unsupported matrix Node version");
  const profile = resolveProfile(process.env);
  const processors = availableParallelism();
  const workers = workersFor(cell.battery as Parameters<typeof workersFor>[0], process.env, processors);
  const sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8" }).trim();
  const project = "pagaqr-matrix-" + randomUUID();
  const env = {
    ...process.env,
    PAGAQR_STACK_PROJECT: project,
    PAGAQR_STACK_DB_PASSWORD: FIXTURE_PASSWORD,
    PAGAQR_STACK_PG_PORT: "0",
    PAGAQR_STACK_MYSQL_PORT: "0",
    PAGAQR_STACK_MONGO_PORT: "0",
    PAGAQR_STACK_DYNAMO_PORT: "0",
  };
  const compose = (...args: string[]) =>
    execFileSync(
      "docker",
      ["compose", "--parallel", "1", "--profile", engine, "--project-name", project, ...args],
      { cwd, env, encoding: "utf8", windowsHide: true, timeout: 480_000 },
    ).trim();
  const config = parse(compose("config")) as { services: Record<string, { image?: string }> };
  if (config.services[cell.service]?.image !== cell.image) throw new Error("Unexpected matrix service image");
  let report: Record<string, unknown>;
  try {
    compose("up", "-d", "--wait", "--wait-timeout", "120", cell.service);
    const match = /^127\.0\.0\.1:(\d+)$/.exec(compose("port", cell.service, String(cell.port)));
    if (!match?.[1]) throw new Error("Matrix service port must be local");
    const port = Number(match[1]);
    const serviceVersion = await probes[engine](port);
    if (engine !== "dynamodb" && !serviceVersion.startsWith(cell.image.split(":")[1] ?? "\0")) {
      throw new Error("Matrix engine reported an unexpected version");
    }
    const contract = runSuite(engine, cell.contract, port, workers, sha);
    report = {
      sha,
      engine,
      image: cell.image,
      serviceVersion,
      status: "success",
      profile,
      node,
      processors,
      workers,
      probe: 1,
      contract,
    };
  } finally {
    // Every invocation owns its unique synthetic project and temporary data.
    compose("down", "--volumes");
  }
  const serialized = JSON.stringify(report);
  console.info(serialized);
  const output = process.env["GITHUB_OUTPUT"];
  if (output) appendFileSync(output, engine + "_" + node.split(".")[0] + "=" + serialized + "\n");
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const engine = process.argv[2] ?? process.env["PAGAQR_MATRIX_ENGINE"];
  if (!engine || !Object.hasOwn(probes, engine)) {
    console.error("Select postgres, mysql, mongodb or dynamodb");
    process.exitCode = 1;
  } else {
    void run(engine as Engine).catch((error: unknown) => {
      console.error(
        engine + " service contract failed: " + (error instanceof Error ? error.message : "unknown error"),
      );
      process.exitCode = 1;
    });
  }
}
