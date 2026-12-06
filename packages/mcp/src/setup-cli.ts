#!/usr/bin/env node
import { argv, cwd, env, stdin, stdout } from "node:process";
import { gitIgnores } from "./capture-store.js";
import { resolveProjectDirectory } from "./diagnose.js";
import { readMasked } from "./masked-terminal.js";
import { databaseStep } from "./setup/database.js";
import type { DatabaseSetup } from "./setup/database.js";
import { runSetup } from "./setup/run.js";
import { installationFile, PRIVATE_FILE, PROGRESS_FILE } from "./setup/state.js";
import { peyStep } from "./setup/steps/pey.js";
import { vercelStep } from "./setup/steps/vercel.js";
import { storeSecretsStep } from "./setup/store-secrets.js";
import { verifyStep } from "./setup/verify.js";
import type { VerifyDeployment } from "./setup/verify.js";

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
            peyStep,
            databaseStep(runtime, privateFile),
            storeSecretsStep(privateFile),
            vercelStep,
            verifyStep(runtime.verifyDeployment, undefined, privateFile),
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
