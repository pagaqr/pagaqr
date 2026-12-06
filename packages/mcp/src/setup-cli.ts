#!/usr/bin/env node
import { argv, cwd, env, stdin, stdout } from "node:process";
import { gitIgnores } from "./capture-store.js";
import { resolveProjectDirectory } from "./diagnose.js";
import { readMasked } from "./masked-terminal.js";
import { databaseStep } from "./setup/database.js";
import type { DatabaseSetup } from "./setup/database.js";
import { runSetup } from "./setup/run.js";
import { installationFile, PRIVATE_FILE, PROGRESS_FILE } from "./setup/state.js";
import type { SetupStep } from "./setup/step.js";
import { storeSecretsStep } from "./setup/store-secrets.js";
import { verifyStep } from "./setup/verify.js";
import type { VerifyDeployment } from "./setup/verify.js";

async function loadStep(name: "pey" | "vercel"): Promise<SetupStep> {
  try {
    const loaded: unknown =
      name === "pey"
        ? await import(new URL("./setup/steps/pey.js", import.meta.url).href)
        : await import(new URL("./setup/steps/vercel.js", import.meta.url).href);
    const step = Object.values(loaded as Record<string, unknown>).find((item): item is SetupStep => {
      if (!item || typeof item !== "object") return false;
      const candidate = item as Partial<SetupStep>;
      return (
        candidate.id === name &&
        typeof candidate.inspect === "function" &&
        typeof candidate.apply === "function"
      );
    });
    if (!step) throw new Error("Invalid installation step");
    return step;
  } catch {
    const awaiting = {
      kind: "blocked",
      reason: "El paso de " + name + " todavía no está disponible en este paquete.",
      next: "Usa un paquete que incluya todos los pasos del instalador.",
    } as const;
    return {
      id: name,
      title: "Configurar " + name,
      inspect: () => Promise.resolve(awaiting),
      apply: () => Promise.resolve(awaiting),
    };
  }
}

async function start() {
  const abort = new AbortController();
  const cancel = () => abort.abort();
  process.once("SIGINT", cancel);
  try {
    const projectDir = cwd();
    return await runSetup({
      stdinTTY: stdin.isTTY === true,
      stdoutTTY: stdout.isTTY === true,
      args: argv.slice(2),
      env,
      projectDir,
      fetch,
      signal: abort.signal,
      terminal: {
        write: (line) => stdout.write(line + "\n"),
        async read(prompt, kind) {
          const buffer = await readMasked(stdin, () => stdout.write(prompt + "\n"), kind === "text");
          if (!buffer) return undefined;
          try {
            return buffer.toString("utf8");
          } finally {
            buffer.fill(0);
          }
        },
      },
      async open() {
        const root = resolveProjectDirectory(projectDir);
        if (!root || !gitIgnores(root, PROGRESS_FILE) || !gitIgnores(root, PRIVATE_FILE))
          throw new Error("Initialize Git in the generated storefront");
        const privateFile = installationFile(root, PRIVATE_FILE);
        const runtime = (await import(
          new URL("./setup/runtime.js", import.meta.url).href
        )) as DatabaseSetup & {
          verifyDeployment: VerifyDeployment;
        };
        return {
          memory: installationFile(root, PROGRESS_FILE),
          steps: [
            await loadStep("pey"),
            databaseStep(runtime, privateFile),
            storeSecretsStep(privateFile),
            await loadStep("vercel"),
            verifyStep(runtime.verifyDeployment),
          ],
        };
      },
    });
  } finally {
    process.off("SIGINT", cancel);
  }
}

void start().then(
  (code) => {
    process.exitCode = code;
  },
  () => {
    process.exitCode = 2;
  },
);
