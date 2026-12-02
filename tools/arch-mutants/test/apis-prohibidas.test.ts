import { describe, expect, test } from "vitest";
import { eslintRules, tscCoreErrors, withMutants } from "./harness.js";

const CORE = "packages/pagaqr/src/core/__arch_mutant__.ts";

const lint = (source: string) => withMutants({ [CORE]: source }, () => eslintRules(CORE));
const tsc = (source: string) => withMutants({ [CORE]: source }, () => tscCoreErrors());

describe("forbidden APIs inside the core", () => {
  test("a clean core file passes ESLint and the isolated core type-check", async () => {
    const clean = "export const twice = (n: number): number => n * 2;\n";
    expect(await lint(clean)).toEqual([]);
    expect(await tsc(clean)).toEqual([]);
  });

  test("the core does not use fetch", async () => {
    expect(await lint("export const f = () => fetch('x');\n")).toContain("no-restricted-globals");
  });

  test("the core does not use process.env", async () => {
    expect(await lint("export const v = process.env['X'];\n")).toContain("no-restricted-globals");
    // TS2580 or TS2591: both are TypeScript's "Cannot find name 'process'" diagnostic.
    expect(await tsc("export const v = process.env['X'];\n")).toEqual(
      expect.arrayContaining([expect.stringMatching(/^TS25(80|91)$/)]),
    );
  });

  test("the core does not use process through bracket access", async () => {
    expect(await lint("export const v = process['env'];\n")).toContain("no-restricted-globals");
  });

  test("the core does not use Date", async () => {
    expect(await lint("export const d = () => new Date();\n")).toContain("no-restricted-globals");
    expect(await lint("export const n = () => Date.now();\n")).toContain("no-restricted-globals");
  });

  test("the core does not reach fetch or Date through globalThis", async () => {
    expect(await lint("export const f = () => globalThis.fetch('x');\n")).toContain(
      "no-restricted-properties",
    );
    expect(await lint("export const n = () => globalThis.Date.now();\n")).toContain(
      "no-restricted-properties",
    );
  });

  test("the core does not use Date as a type", async () => {
    expect(await lint("export const at = (d: Date): number => d.getTime();\n")).toContain(
      "@typescript-eslint/no-restricted-types",
    );
  });

  test("the isolated core type-check does not know fetch", async () => {
    expect(await tsc("export const f = () => fetch('x');\n")).toContain("TS2304");
  });

  test("the core rejects fetch, process and Date", async () => {
    expect(await lint("export const n = () => Date.now();\n")).toContain("no-restricted-globals");
    expect(await lint("export const f = () => fetch('x');\n")).toContain("no-restricted-globals");
    // TS2580 or TS2591: both are TypeScript's "Cannot find name 'process'" diagnostic.
    expect(await tsc("export const v = process.env['X'];\n")).toEqual(
      expect.arrayContaining([expect.stringMatching(/^TS25(80|91)$/)]),
    );
  });
});
