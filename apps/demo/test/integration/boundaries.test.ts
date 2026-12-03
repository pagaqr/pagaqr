import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { describe, expect, test } from "vitest";

const SRC = join(import.meta.dirname, "../../src");
const STORE = join(SRC, "store");
// The payment composition: server-only, the one place that reads the pey settings.
const PAYMENTS = join(SRC, "pagaqr");
const walk = (dir: string, pattern: RegExp): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path, pattern) : pattern.test(name) ? [path] : [];
  });
const code = walk(SRC, /\.tsx?$/);
const read = (path: string) => readFileSync(path, "utf8");

/**
 * Every module a file pulls in at runtime: static imports (also multi-line), re-exports, dynamic
 * import() and require(). Type-only imports and exports are erased by the compiler and skipped.
 */
function runtimeSpecifiers(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(/\b(import|export)\s+(type\s+)?([^;]*?)\s*from\s*["']([^"']+)["']/g))
    if (!m[2]) found.push(m[4] ?? "");
  for (const m of text.matchAll(/^\s*import\s*["']([^"']+)["']/gm)) found.push(m[1] ?? "");
  for (const m of text.matchAll(/\b(?:import|require)\s*\(\s*([^)]*)\)/g)) found.push(m[1]?.trim() ?? "");
  return found.map((s) => s.replace(/^["'`]|["'`]$/g, ""));
}

const resolveLocal = (from: string, specifier: string): string | undefined => {
  const base = resolve(dirname(from), specifier);
  return [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find(
    (p) => existsSync(p) && statSync(p).isFile(),
  );
};

const PACKAGES_ALLOWED = [/^react$/, /^next\/(link|navigation)$/, /^@pagaqr\/checkout-react$/];
const allowedPackage = (specifier: string) => PACKAGES_ALLOWED.some((rule) => rule.test(specifier));
const STORE_ALLOWED = [join(STORE, "money.ts")];

/** Walks the client graph from a "use client" file and returns every module it may not load. */
function forbiddenFrom(entry: string): string[] {
  const seen = new Set<string>();
  const problems: string[] = [];
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const specifier of runtimeSpecifiers(read(file))) {
      if (!specifier.startsWith(".")) {
        if (!allowedPackage(specifier)) problems.push(`${relative(SRC, file)} loads ${specifier}`);
        continue;
      }
      const target = resolveLocal(file, specifier);
      if (!target) problems.push(`${relative(SRC, file)} loads unresolved ${specifier}`);
      else if (target.startsWith(PAYMENTS) || (target.startsWith(STORE) && !STORE_ALLOWED.includes(target)))
        problems.push(`${relative(SRC, file)} loads ${relative(SRC, target)}`);
      else visit(target);
    }
  };
  visit(entry);
  return problems;
}

describe("server and browser boundary", () => {
  test("keeps the SDK out of client components", () => {
    const clients = code.filter((path) => /^["']use client["']/.test(read(path).trimStart()));
    expect(clients.length).toBeGreaterThan(0);
    expect(clients.flatMap(forbiddenFrom)).toEqual([]);
  });

  test("lets client components load the checkout by its exact name and nothing else of pagaqr", () => {
    expect(allowedPackage("@pagaqr/checkout-react")).toBe(true);
    for (const specifier of [
      "pagaqr",
      "pagaqr/fetch",
      "@pagaqr/postgres",
      "@pagaqr/checkout-react/dist/index.js",
      "@pagaqr/checkout-reactx",
    ]) {
      expect(allowedPackage(specifier), specifier).toBe(false);
    }
    const clients = code.filter((path) => /^["']use client["']/.test(read(path).trimStart()));
    expect(clients.some((path) => runtimeSpecifiers(read(path)).includes("@pagaqr/checkout-react"))).toBe(
      true,
    );
  });

  test("never reads payment secrets from the store code", () => {
    for (const path of code.filter((p) => !p.startsWith(PAYMENTS)))
      expect(read(path), relative(SRC, path)).not.toMatch(/\bPEY_|NEXT_PUBLIC_PEY/);
  });

  test("keeps the payment composition on the server", () => {
    const composition = code.filter((path) => path.startsWith(PAYMENTS));
    expect(composition.length).toBeGreaterThan(0);
    for (const path of composition)
      expect(read(path).trimStart(), relative(SRC, path)).toMatch(/^import "server-only";/);
    for (const path of code) expect(read(path), relative(SRC, path)).not.toMatch(/NEXT_PUBLIC_/);
  });

  test("uses no raw HTML, scripts or external resources", () => {
    const rawHtml = /dangerouslySetInnerHTML|<script|next\/script|@import/i;
    const external = /https?:\/\/|["'(]\s*\/\/[a-z0-9]/i;
    for (const path of walk(SRC, /\.(tsx?|css)$/)) {
      expect(read(path), relative(SRC, path)).not.toMatch(rawHtml);
      // Only the composition names a URL: the gateway's, which never reaches a page.
      if (!path.startsWith(PAYMENTS + sep)) expect(read(path), relative(SRC, path)).not.toMatch(external);
    }
  });
});
