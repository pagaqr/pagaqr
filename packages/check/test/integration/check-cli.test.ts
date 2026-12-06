import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { expect, test } from "vitest";
import { buildCheck } from "../support/check-build.js";
import { createFixture } from "../support/check-fixture.js";

test("produces the same result through the declared bin and public CLI export", () => {
  const packageDir = buildCheck();
  const fixture = createFixture();
  const packageJson = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8")) as {
    bin: { "pagaqr-check": string };
  };
  const args = ["verify", "--root", fixture.root, "--json"];
  const options = { cwd: packageDir, encoding: "utf8" } as const;
  const bin = spawnSync(process.execPath, [packageJson.bin["pagaqr-check"], ...args], options);
  const exported = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      'import { runCheck } from "@pagaqr/check/cli"; process.exitCode = await runCheck(process.argv.slice(1));',
      "--",
      ...args,
    ],
    options,
  );
  expect(bin.status, bin.stderr).toBe(0);
  expect(exported.status, exported.stderr).toBe(0);
  expect(JSON.parse(bin.stdout)).toEqual(JSON.parse(exported.stdout));
  expect(JSON.parse(exported.stdout)).toMatchObject({
    controls: [{ id: fixture.control.id, status: "passed", executedTests: 1 }],
  });
}, 15_000);

test("reports setup failure without credit when a patch breaks syntax", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture(undefined, 'return value === "allowed"', "return (");
  const output: string[] = [];
  expect(
    await runCheck(["mutate", "--root", fixture.root, "--json"], { write: (line) => output.push(line) }),
  ).toBe(1);
  expect(JSON.parse(output.join(""))).toMatchObject({
    ok: false,
    controls: [{ status: "setup", executedTests: 0 }],
  });
});

test("reports that a required backend is unavailable", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  let requests = 0;
  const backend = createServer((_req, res) => {
    requests++;
    res.writeHead(503).end();
  });
  await new Promise<void>((resolve) => backend.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = backend.address() as AddressInfo;
    const fixture = createFixture(`
      import { test } from "vitest";
      const health = await fetch("http://127.0.0.1:${port}/health");
      if (!health.ok) throw new Error("Required backend unavailable");
      test("accepts the approved value", () => {});
    `);
    const output: string[] = [];
    expect(
      await runCheck(["verify", "--root", fixture.root, "--json"], { write: (line) => output.push(line) }),
    ).toBe(1);
    expect(requests).toBe(1);
    expect(JSON.parse(output.join(""))).toMatchObject({
      ok: false,
      controls: [{ test: fixture.control.test, status: "setup", executedTests: 0 }],
    });
  } finally {
    await new Promise<void>((resolve) => {
      backend.close(() => resolve());
      backend.closeAllConnections();
    });
  }
});

test("identifies the invalid control reference in text and JSON", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture();
  fixture.json("pagaqr.check.json", {
    version: 1,
    controls: [{ ...fixture.control, references: ["OWASP-1"] }],
  });
  for (const command of ["verify", "mutate"]) {
    for (const args of [[], ["--json"]]) {
      const output: string[] = [];
      expect(
        await runCheck([command, "--root", fixture.root, ...args], { write: (line) => output.push(line) }),
      ).toBe(1);
      const cause = "Invalid risk reference for " + fixture.control.id;
      if (args.length) expect(JSON.parse(output.join(""))).toHaveProperty("error", cause);
      else expect(output.join("")).toContain(cause);
    }
  }
});

async function expectCheckDiagnostic(
  root: string,
  command: "verify" | "mutate",
  message: string,
  canary: string,
): Promise<void> {
  const { runCheck } = await import("../../src/cli/index.js");
  for (const args of [[], ["--json"]]) {
    const output: string[] = [];
    expect(await runCheck([command, "--root", root, ...args], { write: (line) => output.push(line) })).toBe(
      1,
    );
    const result = output.join("\n");
    if (args.length) expect.soft(JSON.parse(result)).toHaveProperty("error", message);
    else expect.soft(result).toContain(message);
    expect(result).not.toContain(root);
    expect(result).not.toContain(canary);
  }
}

test("identifies a hash mismatch in text and JSON", async () => {
  const fixture = createFixture();
  const canary = "private-test-content";
  fixture.write(fixture.control.test.path, canary);
  await expectCheckDiagnostic(
    fixture.root,
    "verify",
    `SHA-256 mismatch for ${fixture.control.test.path}`,
    canary,
  );
});

test("identifies a disabled test modifier in text and JSON", async () => {
  const canary = "private-case-content";
  for (const modifier of ["skip", "fails"]) {
    const fixture = createFixture(
      [
        'import { writeFileSync } from "node:fs";',
        'import { expect, test } from "vitest";',
        'writeFileSync(new URL("./execution-marker", import.meta.url), "loaded");',
        `test.${modifier}("accepts the approved value", () => expect("${canary}").toBe("approved"));`,
      ].join("\n"),
    );
    await expectCheckDiagnostic(
      fixture.root,
      "verify",
      `Disabled or dynamic test modifier ${modifier} in ${fixture.control.test.path}:4`,
      canary,
    );
    expect(existsSync(join(fixture.root, "tests", "execution-marker"))).toBe(false);
  }
});

test("identifies a mutation anchor that does not occur once in text and JSON", async () => {
  const fixture = createFixture();
  const path = "tests/subject.ts";
  const canary = "private-mutation-fragment";
  fixture.json(fixture.control.mutant.path, {
    files: [fixture.control.test.path, path],
    edits: [{ path, before: canary, after: "replacement" }],
  });
  fixture.json("pagaqr.check.json", {
    version: 1,
    controls: [
      {
        ...fixture.control,
        mutant: { ...fixture.control.mutant, sha256: fixture.getHash(fixture.control.mutant.path) },
      },
    ],
  });
  await expectCheckDiagnostic(
    fixture.root,
    "mutate",
    `Mutation anchor must occur exactly once: ${path}`,
    canary,
  );
});

test("rejects a missing mapping or a private path used as a reference", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture();
  for (const references of [undefined, ["private/risk-notes.md"]]) {
    fixture.json("pagaqr.check.json", { version: 1, controls: [{ ...fixture.control, references }] });
    const output: string[] = [];
    expect(
      await runCheck(["verify", "--root", fixture.root, "--json"], { write: (line) => output.push(line) }),
    ).toBe(1);
    expect(JSON.parse(output.join(""))).toMatchObject({
      ok: false,
      error: "Invalid risk reference for " + fixture.control.id,
    });
  }
});

test("does not expose credentials from an unexpected runner error", async () => {
  const { vi } = await import("vitest");
  const manifest = await import("../../src/manifest/index.js");
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture();
  const spy = vi.spyOn(manifest, "loadManifest").mockImplementation(() => {
    throw new Error("fetch failed: https://example:private-canary@example.invalid");
  });
  try {
    for (const args of [[], ["--json"]]) {
      const output: string[] = [];
      expect(
        await runCheck(["verify", "--root", fixture.root, ...args], { write: (line) => output.push(line) }),
      ).toBe(1);
      expect(output.join("")).not.toContain("private-canary");
      expect(output.join("")).toContain("Check could not complete the operation");
    }
  } finally {
    spy.mockRestore();
  }
});

test("reports pending ownership without crediting verification", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture();
  const pending = { id: "pending-provider-capture", owner: "integration", phase: 4 };
  fixture.json("pagaqr.inventory.json", {
    requiredControls: [fixture.control.id],
    artifacts: [fixture.control.test.path, fixture.control.mutant.path],
    pendingControls: [pending],
  });
  const output: string[] = [];
  expect(
    await runCheck(["verify", "--root", fixture.root, "--json"], { write: (line) => output.push(line) }),
  ).toBe(0);
  expect(JSON.parse(output.join(""))).toMatchObject({
    controlCount: 1,
    controls: [{ id: fixture.control.id, ok: true }],
    pendingControls: [{ ...pending, status: "pending", ok: false }],
  });
  const text: string[] = [];
  expect(await runCheck(["verify", "--root", fixture.root], { write: (line) => text.push(line) })).toBe(0);
  expect(text.join("\n")).toMatch(/pending-provider-capture.*integration.*4/);
});

test("reports a red control run as a failed mutation", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture(
    'import { expect, test } from "vitest"; test("accepts the approved value", () => expect(false).toBe(true));',
  );
  const output: string[] = [];
  expect(
    await runCheck(["mutate", "--root", fixture.root, "--json"], { write: (line) => output.push(line) }),
  ).toBe(1);
  expect(JSON.parse(output.join(""))).toMatchObject({ ok: false, controls: [{ status: "control-failed" }] });
});

test("returns a failing exit code for a surviving mutation", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture(
    undefined,
    'return value === "allowed"',
    'return Boolean(value === "allowed")',
  );
  const output: string[] = [];
  expect(
    await runCheck(["mutate", "--root", fixture.root, "--json"], { write: (line) => output.push(line) }),
  ).toBe(1);
  expect(JSON.parse(output.join(""))).toMatchObject({ ok: false, controls: [{ status: "survived" }] });
});

test("reports the verified risk and its mapping", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture();
  const output: string[] = [];
  expect(await runCheck(["verify", "--root", fixture.root], { write: (line) => output.push(line) })).toBe(0);
  expect(output.join(" ")).toContain("approve-only-allowed-value");
  expect(output.join(" ")).toContain("mapeado a CWE-20");
  expect(output.join(" ")).toContain("tests/subject.test.ts > accepts the approved value");
  const json: string[] = [];
  expect(
    await runCheck(["verify", "--root", fixture.root, "--json"], { write: (line) => json.push(line) }),
  ).toBe(0);
  expect(JSON.parse(json.join(""))).toMatchObject({
    ok: true,
    controls: [
      {
        id: fixture.control.id,
        references: fixture.control.references,
        test: fixture.control.test,
        executedTests: 1,
        status: "passed",
      },
    ],
  });
  expect(await runCheck(["verify", "--unknown"], { write: () => undefined })).toBe(2);
});

test("rejects a missing named case and reports that no test matched", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const fixture = createFixture('import { test } from "vitest"; test("different case", () => {});');
  const output: string[] = [];
  expect(
    await runCheck(["verify", "--root", fixture.root, "--json"], { write: (line) => output.push(line) }),
  ).toBe(1);
  expect(JSON.parse(output.join(""))).toMatchObject({
    ok: false,
    controls: [{ status: "missing", executedTests: 0 }],
  });
});

test("publishes a loopback endpoint that closes on abort", async () => {
  const { runCheck } = await import("../../src/cli/index.js");
  const controller = new AbortController();
  let report = "";
  const exit = await runCheck(["pey-mock"], {
    signal: controller.signal,
    write: (line) => {
      report = line;
      controller.abort();
    },
  });
  expect(exit).toBe(0);
  expect(new URL(report).hostname).toBe("127.0.0.1");
  await expect(fetch(report)).rejects.toThrow();
});
