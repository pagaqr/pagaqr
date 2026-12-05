import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { buildCheck } from "../support/check-build.js";
import { runCheck } from "../../src/cli/index.js";
import { inspectPeyEnvironment } from "../../src/environment/index.js";

const TRAP_KEY = "TRAMPA-llave-real-9f3c2a";
const REAL = { PEY_API_KEY: TRAP_KEY, PEY_BASE_URL: "https://api.pey.mx" };
const SIMULATOR = { PEY_API_KEY: TRAP_KEY, PEY_BASE_URL: "http://127.0.0.1:4010" };
// A Vercel build carries VERCEL=1 and CI=1.
const VERCEL = { VERCEL: "1", CI: "1" };

async function run(env: NodeJS.ProcessEnv, json = false) {
  const lines: string[] = [];
  const code = await runCheck(json ? ["env", "--json"] : ["env"], { env, write: (line) => lines.push(line) });
  return { code, output: lines.join("\n") };
}

describe("real pey credentials outside production", () => {
  test("accepts the simulator in the CI", () => {
    expect(inspectPeyEnvironment({ CI: "true", ...SIMULATOR })).toMatchObject({ applies: true, ok: true });
  });

  test("refuses real pey credentials in the CI", () => {
    expect(inspectPeyEnvironment({ CI: "true", ...REAL })).toEqual({
      applies: true,
      ok: false,
      context: "ci",
      code: "real_pey_credentials_outside_production",
      variables: ["PEY_API_KEY", "PEY_BASE_URL"],
    });
  });

  test("refuses a key without a base URL, which points to pey itself", () => {
    expect(inspectPeyEnvironment({ CI: "1", PEY_API_KEY: TRAP_KEY })).toMatchObject({
      ok: false,
      variables: ["PEY_API_KEY"],
    });
  });

  test("refuses real pey credentials in a Vercel preview or development build, not in production", () => {
    expect(inspectPeyEnvironment({ ...VERCEL, VERCEL_ENV: "preview", ...REAL })).toMatchObject({
      ok: false,
      context: "vercel-preview",
    });
    expect(inspectPeyEnvironment({ ...VERCEL, VERCEL_ENV: "development", ...REAL })).toMatchObject({
      ok: false,
    });
    expect(inspectPeyEnvironment({ ...VERCEL, VERCEL_ENV: "production", ...REAL })).toMatchObject({
      applies: false,
      ok: true,
    });
  });

  test("lets a CI decide by itself, whatever VERCEL_ENV it carries", () => {
    expect(inspectPeyEnvironment({ CI: "true", VERCEL_ENV: "production", ...REAL })).toMatchObject({
      applies: true,
      ok: false,
      context: "ci",
    });
  });

  test("fails closed in a Vercel build that does not expose VERCEL_ENV", () => {
    expect(inspectPeyEnvironment({ ...VERCEL, ...REAL })).toMatchObject({
      ok: false,
      context: "vercel-unknown",
    });
  });

  test("does not judge a developer machine", () => {
    expect(inspectPeyEnvironment({ ...REAL })).toMatchObject({ applies: false, ok: true });
    expect(inspectPeyEnvironment({ CI: "false", ...REAL })).toMatchObject({ applies: false, ok: true });
  });

  test("accepts a CI or a preview without pey credentials", () => {
    expect(inspectPeyEnvironment({ CI: "true" })).toMatchObject({ applies: true, ok: true });
    expect(
      inspectPeyEnvironment({ ...VERCEL, VERCEL_ENV: "preview", PEY_BASE_URL: "https://api.pey.mx" }),
    ).toMatchObject({
      ok: true,
    });
  });

  test("treats only loopback hosts as the simulator", () => {
    for (const host of [
      "http://localhost:4010",
      "http://LOCALHOST:4010",
      "http://[::1]:4010",
      "http://127.0.0.2:4010",
      "http://user:pass@127.0.0.1:4010",
    ]) {
      expect(
        inspectPeyEnvironment({ CI: "true", PEY_API_KEY: TRAP_KEY, PEY_BASE_URL: host }),
        host,
      ).toMatchObject({
        ok: true,
      });
    }
    for (const host of [
      "http://127.0.0.1.evil.mx",
      "https://localhost.evil.mx",
      "http://10.0.0.5:4010",
      "http://[::ffff:127.0.0.1]:4010",
      "http://0.0.0.0:4010",
      "http://localhost@api.pey.mx",
      "ftp://localhost/pey",
      "nonsense",
    ]) {
      expect(
        inspectPeyEnvironment({ CI: "true", PEY_API_KEY: TRAP_KEY, PEY_BASE_URL: host }),
        host,
      ).toMatchObject({
        ok: false,
      });
    }
  });
});

describe("pagaqr-check env", () => {
  test("fails and names the variables, never their values", async () => {
    const text = await run({ CI: "true", ...REAL });
    expect(text.code).toBe(1);
    expect(text.output).toContain("PEY_API_KEY");
    expect(text.output).not.toContain(TRAP_KEY);
    const json = await run({ CI: "true", ...REAL }, true);
    expect(json.code).toBe(1);
    expect(JSON.parse(json.output)).toEqual({
      version: 1,
      ok: false,
      applies: true,
      context: "ci",
      code: "real_pey_credentials_outside_production",
      variables: ["PEY_API_KEY", "PEY_BASE_URL"],
    });
    expect(json.output).not.toContain(TRAP_KEY);
  });

  test("never writes the base URL either", async () => {
    const env = { CI: "true", PEY_API_KEY: TRAP_KEY, PEY_BASE_URL: "https://CENTINELA-base.example" };
    for (const json of [false, true]) expect((await run(env, json)).output).not.toContain("CENTINELA-base");
  });

  test("stops the process with a failing exit code through the published binary", () => {
    const packageDir = buildCheck();
    const bin = join(packageDir, "dist/cli/bin.js");
    const refused = spawnSync(process.execPath, [bin, "env"], {
      encoding: "utf8",
      env: { PATH: process.env["PATH"] ?? "", CI: "true", ...REAL },
    });
    expect(refused.status).toBe(1);
    expect(refused.stdout + refused.stderr).not.toContain(TRAP_KEY);
    const accepted = spawnSync(process.execPath, [bin, "env"], {
      encoding: "utf8",
      env: { PATH: process.env["PATH"] ?? "", CI: "true", ...SIMULATOR },
    });
    expect(accepted.status).toBe(0);
  }, 60_000);

  test("passes with the simulator, and says when the check does not apply", async () => {
    expect((await run({ CI: "true", ...SIMULATOR })).code).toBe(0);
    const local = await run({ ...REAL });
    expect(local.code).toBe(0);
    expect(local.output).toContain("no aplica");
  });
});

test("scopes real provider credentials to production and admits the simulator in CI", () => {
  for (const [env, context] of [
    [{ CI: "true", ...REAL }, "ci"],
    [{ ...VERCEL, VERCEL_ENV: "preview", ...REAL }, "vercel-preview"],
  ] as const) {
    expect(inspectPeyEnvironment(env)).toEqual({
      applies: true,
      ok: false,
      context,
      code: "real_pey_credentials_outside_production",
      variables: ["PEY_API_KEY", "PEY_BASE_URL"],
    });
  }
  expect(inspectPeyEnvironment({ CI: "true", ...SIMULATOR })).toEqual({
    applies: true,
    ok: true,
    context: "ci",
  });
  expect(inspectPeyEnvironment({ ...VERCEL, VERCEL_ENV: "production", ...REAL })).toEqual({
    applies: false,
    ok: true,
  });
});
