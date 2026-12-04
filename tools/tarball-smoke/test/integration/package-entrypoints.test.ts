import { execFileSync, execSync, spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join, sep } from "node:path";
import { rolldown } from "rolldown";
import { afterAll, beforeAll, expect, test } from "vitest";
import { parse } from "yaml";

const ROOT = join(import.meta.dirname, "..", "..", "..", "..");
const NODE_24 =
  "node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f";
const NOTICE = '{ "nota": "Pagó en café ☕" }';
const GUARD = "pagaqr: este módulo solo corre en el servidor";
const canaries = {
  FIXTURE_API_KEY: "fixture-server-api-private-canary",
  FIXTURE_WHSEC: "fixture-server-webhook-private-canary",
};
let fixture: ReturnType<typeof mkdtempDisposableSync> | undefined;
let entries: Record<string, string[]>;

function directory(): string {
  if (!fixture) throw new Error("The isolated consumer is not prepared");
  return fixture.path;
}

function pnpm(args: string[], cwd: string): string {
  const cli = process.env["npm_execpath"];
  if (!cli) throw new Error("Run the installed package checks through pnpm");
  const options = { cwd, encoding: "utf8" as const, stdio: "pipe" as const, windowsHide: true };
  if (/\.[cm]?js$/i.test(cli)) return execFileSync(process.execPath, [cli, ...args], options);
  return execFileSync(cli, args, options);
}

function serverPackages() {
  const members = JSON.parse(pnpm(["-r", "ls", "--depth", "-1", "--json"], ROOT)) as {
    name: string;
    path: string;
  }[];
  return members.flatMap(({ name, path }) => {
    const manifest = JSON.parse(readFileSync(join(path, "package.json"), "utf8")) as {
      private?: boolean;
      exports?: Record<string, unknown>;
    };
    if (manifest.private) return [];
    const specifiers = Object.entries(manifest.exports ?? {}).flatMap(([subpath, target]) =>
      target !== null &&
      typeof target === "object" &&
      (Object.hasOwn(target, "node") || Object.hasOwn(target, "react-server"))
        ? [name + subpath.slice(1)]
        : [],
    );
    return specifiers.length ? [{ name, path, specifiers }] : [];
  });
}

beforeAll(() => {
  fixture = mkdtempDisposableSync(join(tmpdir(), "pagaqr-installed-"));
  const packages = serverPackages();
  expect(packages.length).toBeGreaterThan(0);
  pnpm(packages.flatMap(({ name }) => ["--filter", name]).concat(["-r", "run", "build"]), ROOT);
  const tarballs = Object.fromEntries(
    packages.map(({ name, path }) => {
      const before = new Set(readdirSync(directory()));
      pnpm(["pack", "--pack-destination", directory()], path);
      const archives = readdirSync(directory()).filter(
        (archive) => archive.endsWith(".tgz") && !before.has(archive),
      );
      const [archive] = archives;
      if (archives.length !== 1 || !archive) throw new Error("Expected one local archive for " + name);
      return [name, "file:./" + archive];
    }),
  );
  const { catalog } = parse(readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8")) as {
    catalog: { express: string };
  };
  writeFileSync(
    join(fixture.path, "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      dependencies: { ...tarballs, express: catalog.express },
    }),
  );
  execSync("npm install --ignore-scripts --no-audit --no-fund --prefer-offline", {
    cwd: fixture.path,
    stdio: "pipe",
    windowsHide: true,
    timeout: 120_000,
  });
  const symbols =
    "const names=await Promise.all(process.argv.slice(1).map(async id=>[id,Object.keys(await import(id))]));" +
    "process.stdout.write(JSON.stringify(Object.fromEntries(names)));";
  entries = JSON.parse(
    execFileSync(
      process.execPath,
      ["--input-type=module", "-e", symbols, ...packages.flatMap(({ specifiers }) => specifiers)],
      { cwd: fixture.path, encoding: "utf8", windowsHide: true },
    ),
  ) as Record<string, string[]>;
  expect(Object.keys(entries).sort()).toEqual(packages.flatMap(({ specifiers }) => specifiers).sort());
  writeFileSync(
    join(fixture.path, "server.cjs"),
    [
      "const NOTICE=" + JSON.stringify(NOTICE) + ";",
      "const express=require('express');",
      "const sdk=require('pagaqr');",
      "if(sdk.PAGAQR_ENTRY!=='server'||!process.env.FIXTURE_API_KEY||!process.env.FIXTURE_WHSEC) process.exit(1);",
      "const modules=Object.entries(" +
        JSON.stringify(entries) +
        ").every(([id,names])=>{const entry=require(id);return names.every(name=>entry[name]!==undefined);});",
      "const app=express();",
      "app.get('/status',(_req,res)=>res.json({sdk:sdk.PAGAQR_ENTRY,modules}));",
      "app.get('/',(_req,res)=>res.type('html').send('<main>synthetic store</main>'));",
      "const {createExpressHandler}=require('@pagaqr/express');",
      "const {createNoticeRoute}=require('pagaqr/fetch');",
      "const seen=[];",
      "const receiver=createNoticeRoute({handlePaymentNotice:async({rawBody})=>{seen.push(Buffer.from(rawBody).toString('hex'));return {status:200};}});",
      "app.post('/notice',createExpressHandler(request=>receiver(request),{storeOrigin:'https://shop.example.test'}));",
      "const server=app.listen(0,'127.0.0.1',async()=>{",
      "try{const base='http://127.0.0.1:'+server.address().port;",
      "const state=await (await fetch(base+'/status')).json();",
      "const html=await (await fetch(base)).text();",
      "const notice=(await fetch(base+'/notice',{method:'POST',headers:{'content-type':'application/json'},body:NOTICE})).status;",
      "process.stdout.write(JSON.stringify({node:process.versions.node,state,html,notice,seen}));",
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

test("exports the SDK entrypoints the installed shop uses", () => {
  expect(entries["pagaqr/app"]).toEqual(expect.arrayContaining(["createPagaqr", "PagaqrStartupError"]));
  expect(entries["pagaqr/fetch"]).toEqual(expect.arrayContaining(["createNoticeRoute", "createFetchRoutes"]));
});

test("rejects each server-only package entry in a client build", async () => {
  const installed = join(directory(), "node_modules", "pagaqr");
  const browserGuard = readFileSync(join(installed, "dist", "browser-guard.js"), "utf8");
  expect(browserGuard).toMatch(/import\s+["']server-only["']/);
  const healthy = await client('export const rendered = "healthy-client";');
  expect(healthy).toContain("healthy-client");
  for (const [entry, [name]] of Object.entries(entries)) {
    if (name !== undefined) {
      await expect(
        client("import { " + name + ' as probe } from "' + entry + '"; export { probe };'),
      ).rejects.toThrow(/browser-guard\.js/);
    }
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
    "const entries=" + JSON.stringify(entries) + ";",
    "for(const [id,names] of Object.entries(entries)){const entry=await import(id);if(names.some(name=>entry[name]===undefined))process.exit(1);}",
    "for(const id of Object.keys(entries)) console.log(realpathSync(fileURLToPath(import.meta.resolve(id))));",
  ].join("\n");
  for (const args of [[], ["--conditions=react-server"]]) {
    const loaded = spawnSync(process.execPath, [...args, "--input-type=module", "-e", source], {
      cwd: directory(),
      encoding: "utf8",
      windowsHide: true,
    });
    expect(loaded.status, loaded.stderr).toBe(0);
    const paths = loaded.stdout.trim().split(/\r?\n/);
    const specifiers = Object.keys(entries);
    expect(paths).toHaveLength(specifiers.length);
    for (const [index, specifier] of specifiers.entries()) {
      const segments = specifier.split("/");
      const packageName = segments.slice(0, specifier.startsWith("@") ? 2 : 1).join("/");
      const installed = realpathSync(join(directory(), "node_modules", packageName)) + sep;
      expect(paths[index]?.startsWith(installed), specifier).toBe(true);
    }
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
    const output = JSON.parse(result.stdout) as {
      node: string;
      state: unknown;
      html: string;
      notice: number;
      seen: string[];
    };
    expect(output.node).toMatch(new RegExp("^" + major + "\\."));
    expect(output.state).toEqual({ sdk: "server", modules: true });
    expect(output.html).toBe("<main>synthetic store</main>");
    expect([output.notice, output.seen]).toEqual([200, [Buffer.from(NOTICE).toString("hex")]]);
    for (const canary of Object.values(canaries)) expect(result.stdout + result.stderr).not.toContain(canary);
  }
});

test("type-checks the installed Express bridge from a CommonJS consumer", () => {
  writeFileSync(
    join(directory(), "bridge-types.cts"),
    [
      'import bridge = require("@pagaqr/express");',
      'import type { IncomingMessage, ServerResponse } from "node:http";',
      "type Middleware = (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void;",
      'const mounted: Middleware = bridge.createExpressHandler(() => new Response(null), { storeOrigin: "https://shop.example.test" });',
      "// @ts-expect-error the store origin is required",
      "bridge.createExpressHandler(() => new Response(null), {});",
      "export = mounted;",
    ].join("\n"),
  );
  writeFileSync(
    join(directory(), "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        target: "es2024",
        lib: ["es2024"],
        module: "nodenext",
        moduleResolution: "nodenext",
        types: ["node"],
        typeRoots: [join(ROOT, "node_modules", "@types")],
      },
      files: ["bridge-types.cts"],
    }),
  );
  const tsc = createRequire(join(ROOT, "packages", "express", "package.json")).resolve("typescript/bin/tsc");
  const checked = spawnSync(process.execPath, [tsc, "-p", "tsconfig.json"], {
    cwd: directory(),
    encoding: "utf8",
    windowsHide: true,
    timeout: 60_000,
  });
  expect(checked.stdout + checked.stderr).toBe("");
  expect(checked.status).toBe(0);
});
