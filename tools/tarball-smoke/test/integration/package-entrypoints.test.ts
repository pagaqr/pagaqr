import { execFileSync, execSync, spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { rolldown } from "rolldown";
import { afterAll, beforeAll, expect, test } from "vitest";
import { parse } from "yaml";

const ROOT = join(import.meta.dirname, "..", "..", "..", "..");
const SDK = join(ROOT, "packages", "pagaqr");
const NODE_24 =
  "node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f";
const ENTRIES = {
  pagaqr: "PAGAQR_ENTRY",
  "pagaqr/pey": "createPeyGateway",
  "pagaqr/fetch": "createNoticeVerifier",
  "pagaqr/app": "createNoticeHandler",
};
const GUARD = "pagaqr: este módulo solo corre en el servidor";
const canaries = {
  FIXTURE_API_KEY: "fixture-server-api-private-canary",
  FIXTURE_WHSEC: "fixture-server-webhook-private-canary",
};
let fixture: ReturnType<typeof mkdtempDisposableSync> | undefined;

function directory(): string {
  if (!fixture) throw new Error("The isolated consumer is not prepared");
  return fixture.path;
}

function pnpm(args: string[], cwd: string): void {
  const cli = process.env["npm_execpath"];
  if (!cli) throw new Error("Run the installed package checks through pnpm");
  if (/\.[cm]?js$/i.test(cli))
    execFileSync(process.execPath, [cli, ...args], { cwd, stdio: "pipe", windowsHide: true });
  else execFileSync(cli, args, { cwd, stdio: "pipe", windowsHide: true });
}

beforeAll(() => {
  fixture = mkdtempDisposableSync(join(tmpdir(), "pagaqr-installed-"));
  pnpm(["run", "build"], SDK);
  pnpm(["pack", "--pack-destination", fixture.path], SDK);
  const archives = readdirSync(fixture.path).filter((name) => /^pagaqr-.*\.tgz$/.test(name));
  const [archive] = archives;
  if (archives.length !== 1 || !archive) throw new Error("Expected one local SDK archive");
  const { catalog } = parse(readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8")) as {
    catalog: { express: string };
  };
  writeFileSync(
    join(fixture.path, "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      dependencies: { pagaqr: "file:./" + archive, express: catalog.express },
    }),
  );
  execSync("npm install --ignore-scripts --no-audit --no-fund --prefer-offline", {
    cwd: fixture.path,
    stdio: "pipe",
    windowsHide: true,
    timeout: 120_000,
  });
  writeFileSync(
    join(fixture.path, "server.cjs"),
    [
      "const express=require('express');",
      "const sdk=require('pagaqr');",
      "if(sdk.PAGAQR_ENTRY!=='server'||!process.env.FIXTURE_API_KEY||!process.env.FIXTURE_WHSEC) process.exit(1);",
      "const modules=Object.entries(" +
        JSON.stringify(ENTRIES) +
        ").every(([id,name])=>require(id)[name]!==undefined);",
      "const app=express();",
      "app.get('/status',(_req,res)=>res.json({sdk:sdk.PAGAQR_ENTRY,modules}));",
      "app.get('/',(_req,res)=>res.type('html').send('<main>synthetic store</main>'));",
      "const server=app.listen(0,'127.0.0.1',async()=>{",
      "try{const base='http://127.0.0.1:'+server.address().port;",
      "const state=await (await fetch(base+'/status')).json();",
      "const html=await (await fetch(base)).text();",
      "process.stdout.write(JSON.stringify({node:process.versions.node,state,html}));",
      "}catch{process.exitCode=1;}finally{server.close();}});",
    ].join("\n"),
  );
}, 150_000);

afterAll(() => fixture?.remove());

async function client(source: string): Promise<string> {
  const entry = join(directory(), "client.js");
  writeFileSync(entry, source);
  const build = await rolldown({
    input: entry,
    platform: "browser",
    resolve: { conditionNames: ["browser", "import", "default"] },
    external: (id) => id.startsWith("node:"),
    transform: {
      define: Object.fromEntries(
        Object.entries(canaries).map(([name, value]) => ["process.env." + name, JSON.stringify(value)]),
      ),
    },
    logLevel: "silent",
  });
  try {
    const { output } = await build.generate({ format: "esm" });
    return output.map((chunk) => (chunk.type === "chunk" ? chunk.code : "")).join("\n");
  } finally {
    await build.close();
  }
}

test("rejects each server-only package entry in a client build", async () => {
  const installed = join(directory(), "node_modules", "pagaqr");
  const manifest = JSON.parse(readFileSync(join(installed, "package.json"), "utf8")) as {
    exports: Record<string, unknown>;
  };
  expect(
    Object.keys(manifest.exports)
      .map((entry) => "pagaqr" + entry.slice(1))
      .sort(),
  ).toEqual(Object.keys(ENTRIES).sort());
  const browserGuard = readFileSync(join(installed, "dist", "browser-guard.js"), "utf8");
  expect(browserGuard).toMatch(/import\s+["']server-only["']/);
  const healthy = await client('export const rendered = "healthy-client";');
  expect(healthy).toContain("healthy-client");
  for (const [entry, name] of Object.entries(ENTRIES)) {
    await expect(
      client("import { " + name + ' } from "' + entry + '"; export { ' + name + " };"),
    ).rejects.toThrow(/browser-guard\.js/);
    const sideEffect = await client('import "' + entry + '";');
    expect(sideEffect, entry).toContain(GUARD);
    for (const canary of Object.values(canaries)) expect(sideEffect).not.toContain(canary);
    writeFileSync(join(directory(), "browser.mjs"), sideEffect);
    const execution = spawnSync(process.execPath, ["browser.mjs"], {
      cwd: directory(),
      encoding: "utf8",
      windowsHide: true,
      timeout: 5000,
    });
    expect(execution.status, entry).not.toBe(0);
    expect(execution.stderr, entry).toContain(GUARD);
  }
  for (const canary of Object.values(canaries)) expect(healthy).not.toContain(canary);
});

test("rejects a client path to server configuration despite compiler access to canaries", async () => {
  const control = await client("export const canary = process.env.FIXTURE_API_KEY;");
  expect(control).toContain(canaries.FIXTURE_API_KEY);
  writeFileSync(
    join(directory(), "server-config.js"),
    [
      'import { createPeyGateway } from "pagaqr/pey";',
      'import { createNoticeVerifier } from "pagaqr/fetch";',
      "export const gateway = createPeyGateway({apiKey:process.env.FIXTURE_API_KEY});",
      "export const verify = createNoticeVerifier([process.env.FIXTURE_WHSEC]);",
    ].join("\n"),
  );
  await expect(client('export { gateway, verify } from "./server-config.js";')).rejects.toThrow(
    /browser-guard\.js/,
  );
});

test("loads all installed server entries in both Node resolution conditions", () => {
  const source = [
    "import {realpathSync} from 'node:fs';",
    "import {fileURLToPath} from 'node:url';",
    "const entries=" + JSON.stringify(ENTRIES) + ";",
    "for(const [id,name] of Object.entries(entries)) if((await import(id))[name]===undefined) process.exit(1);",
    "for(const id of Object.keys(entries)) console.log(realpathSync(fileURLToPath(import.meta.resolve(id))));",
  ].join("\n");
  const installed = realpathSync(join(directory(), "node_modules", "pagaqr")) + sep;
  for (const args of [[], ["--conditions=react-server"]]) {
    const loaded = spawnSync(process.execPath, [...args, "--input-type=module", "-e", source], {
      cwd: directory(),
      encoding: "utf8",
      windowsHide: true,
    });
    expect(loaded.status, loaded.stderr).toBe(0);
    const paths = loaded.stdout.trim().split(/\r?\n/);
    expect(paths).toHaveLength(Object.keys(ENTRIES).length);
    for (const path of paths) expect(path.startsWith(installed), path).toBe(true);
  }
});

test("serves an installed CommonJS Express consumer on Node 24 and Node 26", () => {
  const native = spawnSync(process.execPath, ["server.cjs"], {
    cwd: directory(),
    env: { ...process.env, ...canaries },
    encoding: "utf8",
    windowsHide: true,
    timeout: 30_000,
  });
  const legacy = spawnSync(
    "docker",
    [
      "run",
      "--rm",
      "--network",
      "none",
      "--mount",
      "type=bind,source=" + directory() + ",target=/consumer,readonly",
      "--workdir",
      "/consumer",
      ...Object.entries(canaries).flatMap(([name, value]) => ["--env", name + "=" + value]),
      NODE_24,
      "node",
      "server.cjs",
    ],
    { encoding: "utf8", windowsHide: true, timeout: 120_000 },
  );
  for (const [major, result] of [
    [26, native],
    [24, legacy],
  ] as const) {
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).not.toContain("ERR_REQUIRE_ASYNC_MODULE");
    const output = JSON.parse(result.stdout) as { node: string; state: unknown; html: string };
    expect(output.node).toMatch(new RegExp("^" + major + "\\."));
    expect(output.state).toEqual({ sdk: "server", modules: true });
    expect(output.html).toBe("<main>synthetic store</main>");
    for (const canary of Object.values(canaries)) expect(result.stdout + result.stderr).not.toContain(canary);
  }
});
