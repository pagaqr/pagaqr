import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";

export const HOST = "127.0.0.1";

export function productionCommand(port: number) {
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  return { file: process.execPath, args: [next, "start", "--hostname", HOST, "--port", String(port)] };
}

export async function startProductionStore(cwd: string, env: NodeJS.ProcessEnv, port: number) {
  const { file, args } = productionCommand(port);
  const child = spawn(file, args, { cwd, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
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
  });
  const stop = async () => {
    if (!exited) child.kill();
    await closed;
    return { stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr) };
  };
  const url = `http://${HOST}:${port}`;
  const readyBy = performance.now() + 60_000;
  try {
    while (!exited && performance.now() < readyBy) {
      const response = await fetch(url, { signal: AbortSignal.timeout(2_000) }).catch(() => undefined);
      if (response) {
        await response.body?.cancel();
        if (response.ok && !exited) return { url, stop };
      }
      await delay(150);
    }
    throw new Error("The production storefront did not become ready");
  } catch (error) {
    await stop();
    throw error;
  }
}
