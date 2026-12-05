import { resolve } from "node:path";
import { inspectPeyEnvironment } from "../environment/index.js";
import { CheckDiagnostic } from "../manifest/files.js";
import { loadManifest } from "../manifest/index.js";
import { createVitestRunner } from "../manifest/runner.js";
import { mutateControl } from "../mutants/index.js";
import type { MutationResult } from "../mutants/index.js";
import { startPeyMock } from "../pey-mock/index.js";

export interface CheckContext {
  write?: (line: string) => void;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  mutationDirectory?: string;
}

type Command =
  | {
      kind: "verify" | "mutate";
      root: string;
      json: boolean;
    }
  | { kind: "pey-mock"; port: number }
  | { kind: "env"; json: boolean }
  | { kind: "help" };

const MUTATION_FAILURE_STATES = new Set<MutationResult["status"]>([
  "survived",
  "invalid",
  "control-failed",
  "unrelated",
  "missing",
  "timeout",
  "setup",
  "passed",
  "assertion",
]);

function checkErrorMessage(cause: unknown): string {
  return cause instanceof CheckDiagnostic ? cause.message : "Check could not complete the operation";
}

function argumentsFor(args: readonly string[]): Command {
  const [kind, ...rest] = args;
  if (!kind || kind === "--help" || kind === "-h") return { kind: "help" };
  if (kind === "pey-mock") {
    if (rest.length === 0) return { kind, port: 0 };
    const raw = rest[1] ?? "";
    const port = Number(raw);
    if (rest.length === 2 && rest[0] === "--port" && /^\d+$/.test(raw) && port <= 65535) {
      return { kind, port };
    }
  } else if (kind === "env") {
    if (rest.length === 0) return { kind, json: false };
    if (rest.length === 1 && rest[0] === "--json") return { kind, json: true };
  } else if (kind === "verify" || kind === "mutate") {
    let root = process.cwd();
    let json = false;
    for (let index = 0; index < rest.length; index++) {
      const flag = rest[index];
      if (flag === "--json") json = true;
      else if (flag === "--root") {
        const target = rest[++index];
        if (!target || target.startsWith("--")) throw new Error("--root requires a path");
        root = resolve(target);
      } else throw new Error("Unrecognized option");
    }
    return { kind, root, json };
  }
  throw new Error("Unrecognized command or option");
}

async function untilStop(signal: AbortSignal | undefined): Promise<void> {
  if (signal?.aborted) return;
  await new Promise<void>((done) => {
    function stop(): void {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
      signal?.removeEventListener("abort", stop);
      done();
    }
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    signal?.addEventListener("abort", stop, { once: true });
  });
}

async function verifyControls(
  command: Extract<Command, { kind: "verify" | "mutate" }>,
  context: CheckContext,
) {
  const manifest = loadManifest(command.root);
  const runnerEnv = { ...(context.env ?? process.env) };
  const runCase = createVitestRunner(runnerEnv);
  const controls = [];
  for (const risk of manifest.controls) {
    const common = {
      id: risk.id,
      references: risk.references,
      test: risk.test,
      mutant: risk.mutant,
      ...(risk.externalReason === undefined ? {} : { externalReason: risk.externalReason }),
    };
    if (command.kind === "verify") {
      const outcome = await runCase(manifest.root, risk.test);
      controls.push({
        ...common,
        status: outcome.status,
        executedTests: outcome.executedTests,
        ok: outcome.code === 0 && outcome.status === "passed",
      });
    } else {
      const result = await mutateControl(manifest, risk, runCase, context.mutationDirectory);
      controls.push({
        ...common,
        status: result.status,
        ok: result.restored && !MUTATION_FAILURE_STATES.has(result.status),
        baseline: result.control.status,
        restored: result.restored,
        hashes: result.hashes,
        evidenceFile: result.evidenceFile,
        executedTests: result.mutated?.executedTests ?? result.control.executedTests,
      });
    }
  }
  const sourceRevision = runnerEnv.GITHUB_SHA;
  return {
    version: 1,
    command: command.kind,
    ok: controls.every((item) => item.ok),
    manifestSha256: manifest.sha256,
    controlCount: controls.length,
    notCovered: manifest.notCovered,
    // prettier-ignore
    pendingControls: manifest.pendingControls.map((control) => ({ ...control, status: "pending", ok: false })),
    ...(/^[a-f0-9]{40,64}$/i.test(sourceRevision ?? "") ? { sourceRevision } : {}),
    controls,
  };
}

const CONTEXT_NAMES = {
  ci: "El CI",
  "vercel-preview": "Un preview de Vercel",
  "vercel-development": "Un despliegue de desarrollo de Vercel",
  "vercel-unknown": "Una build de Vercel sin VERCEL_ENV",
} as const;

/** Real pey credentials outside production fail the run; only variable names are ever written. */
function checkEnvironment(json: boolean, env: NodeJS.ProcessEnv, write: (line: string) => void): number {
  const inspection = inspectPeyEnvironment(env);
  if (json) write(JSON.stringify({ version: 1, ...inspection }));
  else if (!inspection.applies) write("Sin CI ni preview de Vercel: la comprobación del entorno no aplica.");
  else if (inspection.ok) write(`${CONTEXT_NAMES[inspection.context]}: sin credenciales reales de pey.`);
  else
    write(
      `${CONTEXT_NAMES[inspection.context]} tiene credenciales reales de pey (${inspection.variables.join(", ")}). ` +
        "Fuera de producción solo se usa el simulador.",
    );
  return inspection.ok ? 0 : 1;
}

export async function runCheck(args: readonly string[], context: CheckContext = {}): Promise<number> {
  const write =
    context.write ??
    ((line: string) => {
      process.stdout.write(`${line}\n`);
    });
  let command: Command;
  try {
    command = argumentsFor(args);
  } catch {
    write(
      args.includes("--json")
        ? JSON.stringify({ version: 1, ok: false, code: "invalid-arguments" })
        : "Uso: pagaqr-check verify|mutate [--root RUTA] [--json], env [--json] o pey-mock [--port PUERTO].",
    );
    return 2;
  }
  if (command.kind === "help") {
    write("pagaqr-check verify|mutate [--root RUTA] [--json], env [--json] o pey-mock [--port PUERTO]");
    return 0;
  }
  if (command.kind === "env") return checkEnvironment(command.json, context.env ?? process.env, write);
  try {
    if (command.kind === "pey-mock") {
      const mock = await startPeyMock({ port: command.port });
      try {
        write(mock.baseUrl);
        await untilStop(context.signal);
      } finally {
        await mock.close();
      }
      return 0;
    }
    const report = await verifyControls(command, context);
    if (command.json) write(JSON.stringify(report));
    else {
      for (const control of report.controls) {
        const line = `${control.id}: ${control.status}, mapeado a ${control.references.join(", ")}`;
        write(line + ` · ${control.test.path} > ${control.test.name}`);
        if (control.externalReason) write(`  Parte externa · ${control.externalReason}`);
      }
      for (const { id, owner, phase } of report.pendingControls)
        write(`${id}: pendiente · ${owner} · fase ${phase}`);
      for (const { id, reason } of report.notCovered) write(`${id}: fuera de cobertura · ${reason}`);
    }
    return report.ok ? 0 : 1;
  } catch (cause) {
    const code = command.kind === "pey-mock" ? "mock-failed" : "invalid-manifest-or-runner";
    const error = checkErrorMessage(cause);
    if (command.kind !== "pey-mock" && command.json)
      write(JSON.stringify({ version: 1, ok: false, code, error }));
    else write(`Check no pudo completar la operación (${code}): ${error}.`);
    return 1;
  }
}
