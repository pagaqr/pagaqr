import { spawn, spawnSync, execFileSync, execSync } from "node:child_process";
import { readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

export const PACKAGE = join(import.meta.dirname, "..");
const WORKSPACE = join(PACKAGE, "..", "..");

export interface Manifest {
  name?: string;
  version?: string;
  bin?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

export function manifest(root: string): Manifest {
  return JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as Manifest;
}

export function writeJson(path: string, data: unknown): void {
  writeFileSync(path, JSON.stringify(data));
}

function pnpm(args: string[]): void {
  const executable = process.env.npm_execpath;
  if (!executable) throw new Error("Run the MCP package tests through pnpm");
  const options = { cwd: PACKAGE, stdio: "pipe" as const, windowsHide: true, timeout: 30_000 };
  if (/\.[cm]?js$/i.test(executable)) execFileSync(process.execPath, [executable, ...args], options);
  else execFileSync(executable, args, options);
}

export function build(): string {
  // The compiled entry is also what npm places behind the bin shim.
  pnpm(["run", "build"]);
  return join(PACKAGE, "dist/cli.js");
}

export function install(root: string): string {
  pnpm(["pack", "--pack-destination", root]);
  const [archive] = readdirSync(root).filter((name) => name.endsWith(".tgz"));
  if (!archive) throw new Error("The MCP tarball is missing");
  writeJson(join(root, "package.json"), {
    private: true,
    dependencies: { "@pagaqr/mcp": "file:./" + archive },
  });
  execSync("npm install --ignore-scripts --no-fund --no-audit --prefer-online", {
    cwd: root,
    stdio: "pipe",
    windowsHide: true,
    timeout: 45_000,
  });
  return join(root, "node_modules/@pagaqr/mcp");
}

export function installedFactory(root: string) {
  return spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      'import { createDiagnosticServer } from "@pagaqr/mcp"; process.stdout.write(typeof createDiagnosticServer);',
    ],
    { cwd: root, encoding: "utf8", windowsHide: true, timeout: 8_000 },
  );
}

export function launchError(entry: string, args: string[]): string {
  try {
    execFileSync(process.execPath, [entry, ...args], { encoding: "utf8", stdio: "pipe", timeout: 3_000 });
  } catch (failure) {
    const out = failure as { status: number; stderr: string; stdout: string };
    if (out.status === 2 && out.stdout === "") return out.stderr;
    throw failure;
  }
  return "";
}

export async function requestMcp(
  entry: string,
  project: string,
  commands: readonly { method: string; params?: object }[],
  options: {
    webhookUrl?: string;
    canary?: string;
    installedRoot?: string;
    launchDirectory?: string;
    useCwd?: boolean;
    installer?: boolean;
    auditLog?: boolean;
    templateWrite?: boolean;
    useProjectAlias?: boolean;
  } = {},
) {
  const projectRoot = realpathSync.native(project);
  const cwd = options.launchDirectory ? realpathSync.native(options.launchDirectory) : projectRoot;
  const packageRoot = realpathSync.native(options.installedRoot ?? PACKAGE);
  const workspaceModules = realpathSync.native(join(WORKSPACE, "node_modules"));
  const projectArgument = options.useProjectAlias ? project : projectRoot;
  const child = spawn(
    process.execPath,
    [
      "--permission",
      `--allow-fs-read=${projectRoot}`,
      ...(projectArgument === projectRoot ? [] : [`--allow-fs-read=${projectArgument}`]),
      ...(options.templateWrite ? [`--allow-fs-write=${projectRoot}`] : []),
      ...(cwd === projectRoot ? [] : [`--allow-fs-read=${cwd}`]),
      `--allow-fs-read=${packageRoot}`,
      `--allow-fs-read=${workspaceModules}`,
      realpathSync.native(entry),
      ...(options.useCwd ? [] : ["--project", projectArgument]),
      ...(options.installer ? ["--install"] : []),
      ...(options.auditLog ? ["--audit-log"] : []),
      ...(options.webhookUrl ? ["--webhook-url", options.webhookUrl] : []),
    ],
    {
      cwd,
      env: {
        NODE_ENV: "test",
        SystemRoot: process.env.SystemRoot,
        PEY_API_KEY: options.canary,
        VERCEL_URL: options.canary,
      },
      stdio: "pipe",
      windowsHide: true,
    },
  );
  let stderr = "";
  let stdout = "";
  child.stdout.setEncoding("utf8").on("data", (part: string) => (stdout += part));
  child.stderr.setEncoding("utf8").on("data", (part: string) => (stderr += part));
  const closed = new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  const reader = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const deadline = setTimeout(() => child.kill(), 8_000);
  let id = 0;
  async function send(method: string, params?: object): Promise<unknown> {
    const request = ++id;
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: request, method, params }) + "\n");
    const next = await reader.next();
    if (next.done || next.value === undefined)
      throw new Error("MCP closed before sending a result: " + stderr);
    const line = String(next.value);
    const message = JSON.parse(line) as { id: number; result?: unknown; error?: unknown };
    if (message.id !== request || message.error) throw new Error("Unexpected MCP response: " + line);
    return message.result;
  }
  try {
    const ready = await send("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "pagaqr-fixture", version: "1.0.0" },
    });
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    const results: unknown[] = [];
    for (const { method, params } of commands) results.push(await send(method, params));
    child.stdin.end();
    const code = await closed;
    if (code !== 0) throw new Error("MCP exited before completing stdio: " + stderr);
    return { ready, results, stdout, stderr };
  } finally {
    child.stdin.end();
    await closed.finally(() => clearTimeout(deadline));
  }
}
