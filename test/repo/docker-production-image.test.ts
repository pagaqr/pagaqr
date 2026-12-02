import { expect, inject, test } from "vitest";
import { docker, dockerResult } from "../setup/docker-stack.js";
import { checkoutRequest, stack } from "../setup/compose-fixture.js";

test("excludes Check from the production image", () => {
  const { shop } = inject("stackImages");
  const report = JSON.parse(
    docker([
      "run",
      "--rm",
      "--network",
      "none",
      "--entrypoint",
      "node",
      shop,
      "-e",
      [
        "const specs=['pagaqr','@pagaqr/postgres','pg','@pagaqr/check','@pagaqr/check/pey-mock','mysql2','mongodb','@aws-sdk/client-dynamodb','vitest','typescript'];",
        "const fs=require('node:fs'),path=require('node:path');",
        "const installed=fs.readdirSync('/app/node_modules',{recursive:true,withFileTypes:true}).filter(e=>e.isFile()&&e.name==='package.json').map(e=>JSON.parse(fs.readFileSync(path.join(e.parentPath,e.name),'utf8')).name);",
        "console.log(JSON.stringify({node:process.versions.node,uid:process.getuid(),installed,deps:Object.fromEntries(specs.map(s=>{try{return [s,require.resolve(s)];}catch(e){return [s,e.code];}}))}));",
      ].join(""),
    ]),
  ) as { node: string; uid: number; installed: string[]; deps: Record<string, string> };
  expect(report.node).toBe("26.14.0");
  expect(report.uid).not.toBe(0);
  for (const dep of ["pagaqr", "@pagaqr/postgres", "pg"]) {
    expect(report.deps[dep]).toMatch(/^\/app\/node_modules\//);
    expect(report.installed).toContain(dep);
  }
  for (const dep of [
    "@pagaqr/check",
    "@pagaqr/check/pey-mock",
    "mysql2",
    "mongodb",
    "@aws-sdk/client-dynamodb",
    "vitest",
    "typescript",
  ]) {
    expect(report.deps[dep], dep).toBe("MODULE_NOT_FOUND");
    expect(report.installed, dep).not.toContain(dep);
  }
});

test("excludes private build context from both container images and their build output", () => {
  const images = inject("stackImages");
  const check = "process.stdout.write(String(require('node:fs').existsSync(process.argv[1])));";
  expect(
    docker([
      "run",
      "--rm",
      "--network",
      "none",
      "--entrypoint",
      "node",
      images.mock,
      "-e",
      check,
      "/workspace/" + images.hidden,
    ]),
  ).toBe("false");
  expect(
    docker([
      "run",
      "--rm",
      "--network",
      "none",
      "--entrypoint",
      "node",
      images.shop,
      "-e",
      check,
      "/app/" + images.hidden,
    ]),
  ).toBe("false");
  expect(images.buildOutput).not.toContain(images.canary);
  expect(docker(["image", "inspect", images.shop])).not.toContain(images.canary);
  const scan = [
    "const fs=require('node:fs'),path=require('node:path');",
    "const tokens=process.argv.slice(1).map(s=>Buffer.from(s));",
    "const files=fs.readdirSync('/app',{recursive:true,withFileTypes:true}).filter(e=>e.isFile());",
    "const found=files.some(e=>{const data=fs.readFileSync(path.join(e.parentPath,e.name));return tokens.some(t=>data.includes(t));});",
    "process.stdout.write(String(found));",
  ].join("");
  expect(
    docker([
      "run",
      "--rm",
      "--network",
      "none",
      "--entrypoint",
      "node",
      images.shop,
      "-e",
      scan,
      images.canary,
      "pagaqr-local-test-key",
      "whsec_" + Buffer.alloc(32, 81).toString("base64"),
    ]),
  ).toBe("false");
});

test("fails closed for missing shop configuration or an unexpected webhook receiver", () => {
  const { shop, mock } = inject("stackImages");
  const noTarget = dockerResult(["run", "--rm", "--network", "none", shop]);
  expect(noTarget.status).toBe(1);
  expect(noTarget.stderr).toContain("requires its Compose database and pey endpoint");
  const wrongReceiver = dockerResult([
    "run",
    "--rm",
    "--network",
    "none",
    "-e",
    "PEY_TEST_RECEIVER=https://example.invalid/webhook",
    "-e",
    "PEY_TEST_CONTROL_TOKEN=local-test-only",
    mock,
  ]);
  expect(wrongReceiver.status).toBe(1);
  expect(wrongReceiver.stderr).toContain("receiver configuration rejected");
  expect(wrongReceiver.stderr).not.toContain("example.invalid");
});

test("diagnoses the simulated gateway being disconnected without using an external endpoint", async () => {
  const fixture = stack();
  try {
    fixture.run("--profile", "postgres", "up", "-d", "--no-build", "--wait", "--wait-timeout", "60");
    fixture.run("stop", "--timeout", "10", "pey");
    const response = await fetch("http://127.0.0.1:" + fixture.port("shop", 3000) + "/checkout", {
      ...checkoutRequest(),
      signal: AbortSignal.timeout(8000),
    });
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ kind: "uncertain" });
  } finally {
    fixture.stop();
  }
}, 120_000);
