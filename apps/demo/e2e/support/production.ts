import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";

export const HOST = "127.0.0.1";

export function productionCommand(port: number) {
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  return { file: process.execPath, args: [next, "start", "--hostname", HOST, "--port", String(port)] };
}

export async function startProductionStore(
  cwd: string,
  env: NodeJS.ProcessEnv,
  port: number,
  { file, args } = productionCommand(port),
) {
  const child = spawn(file, args, { cwd, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  let ready = false;
  child.stdout.on("data", (chunk: Buffer) => {
    stdout.push(chunk);
    // Next prints this only after its own socket starts listening.
    ready ||= /\bReady in [\d.]+m?s\b/.test(Buffer.concat(stdout).toString("utf8"));
  });
  child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
  let exited = false;
  const closed = new Promise<void>((resolve) => {
    child.once("error", () => {
      exited = true;
    });
    child.once("close", () => {
      exited = true;
      resolve();
    });
    child.once("exit", () => {
      exited = true;
    });
  });
  const closedWithin = () => Promise.race([closed.then(() => true), delay(5_000, false, { ref: false })]);
  let stopping: Promise<{ stdout: Buffer; stderr: Buffer }> | undefined;
  const terminate = async () => {
    if (!exited) child.kill();
    if (!(await closedWithin())) {
      if (!exited) child.kill("SIGKILL");
      if (!(await closedWithin()))
        throw new Error("The production storefront did not close after termination");
    }
    return { stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr) };
  };
  const stop = () => (stopping ??= terminate());
  const url = `http://${HOST}:${port}`;
  const readyBy = performance.now() + 60_000;
  try {
    while (!exited && performance.now() < readyBy) {
      if (ready) {
        const response = await fetch(url, { signal: AbortSignal.timeout(2_000) }).catch(() => undefined);
        if (response) {
          await response.body?.cancel();
          if (response.ok && !exited) return { url, stop };
        }
      }
      await delay(150);
    }
    throw new Error("The production storefront did not become ready");
  } catch (error) {
    await stop();
    throw error;
  }
}
