import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const PORTS = join(import.meta.dirname, "..", "..", "src", "ports");
const APP = join(import.meta.dirname, "..", "..", "src", "app");

test("no port names a gateway provider", () => {
  for (const file of readdirSync(PORTS)) {
    const source = readFileSync(join(PORTS, file), "utf8");
    const identifiers = source.match(/\b[A-Za-z_$][\w$]*\b/g) ?? [];
    expect(
      identifiers.filter((id) => /pey/i.test(id)),
      file,
    ).toEqual([]);
  }
});

test("the orchestration imports no adapter", () => {
  for (const file of readdirSync(APP)) {
    const source = readFileSync(join(APP, file), "utf8");
    expect(source, file).not.toMatch(/from "\.\.\/adapters\//);
  }
});
