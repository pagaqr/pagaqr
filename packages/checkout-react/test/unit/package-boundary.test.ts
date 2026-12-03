// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { chargeRequest, isLocalBasePath, qrUrl, statusRequest } from "../../src/contract.js";
import { createContractDouble } from "../fixtures/contract-double.js";

const PACKAGE = fileURLToPath(new URL("../../", import.meta.url));
const ORDER = "AbCdEfGhIjKlMnOpQrStUv";
// The package's own compiler, run by Node itself: node_modules/.bin holds a shell wrapper, a .cmd on Windows.
const TSC = createRequire(join(PACKAGE, "package.json")).resolve("typescript/bin/tsc");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

const SDK_REFERENCE =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["']pagaqr(?:\/[^"']*)?["']/;

describe("package boundary", () => {
  it("keeps the SDK out of the browser package", () => {
    const manifest = JSON.parse(readFileSync(join(PACKAGE, "package.json"), "utf8")) as Record<
      string,
      Record<string, string> | undefined
    >;
    expect(Object.keys(manifest.peerDependencies ?? {}).sort()).toEqual(["react", "react-dom"]);
    const sections = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
    const names = sections.flatMap((section) => Object.keys(manifest[section] ?? {}));
    expect(names.filter((name) => name.includes("pagaqr"))).toEqual([]);
  });

  it("never imports the SDK from the package source", () => {
    const offenders = sourceFiles(join(PACKAGE, "src")).filter((file) =>
      SDK_REFERENCE.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("recognises every way the source could reach the SDK", () => {
    for (const line of [
      'import type { PaymentState } from "pagaqr";',
      'import { x } from "pagaqr/fetch";',
      'export * from "pagaqr";',
      'const m = await import("pagaqr/app");',
      'import "pagaqr";',
    ]) {
      expect(SDK_REFERENCE.test(line), line).toBe(true);
    }
    expect(SDK_REFERENCE.test('import { x } from "@pagaqr/checkout-react";')).toBe(false);
  });

  it("never injects HTML", () => {
    const offenders = sourceFiles(join(PACKAGE, "src")).filter((file) =>
      readFileSync(file, "utf8").includes("dangerouslySetInnerHTML"),
    );
    expect(offenders).toEqual([]);
  });

  it("publishes declarations that never mention the SDK", () => {
    const out = mkdtempSync(join(tmpdir(), "checkout-dts-"));
    try {
      execFileSync(process.execPath, [TSC, "-p", join(PACKAGE, "tsconfig.build.json"), "--outDir", out], {
        stdio: "pipe",
      });
      const declarations = readdirSync(out, { recursive: true, encoding: "utf8" }).filter((f) =>
        f.endsWith(".d.ts"),
      );
      expect(declarations.length).toBeGreaterThan(0);
      for (const file of declarations) {
        expect(SDK_REFERENCE.test(readFileSync(join(out, file), "utf8")), file).toBe(false);
      }
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 60_000);

  it("accepts only a local base path", () => {
    expect(isLocalBasePath("/api/pagaqr")).toBe(true);
    expect(isLocalBasePath("/pagos")).toBe(true);
    for (const rejected of [
      "https://otro.mx/api",
      "//otro.mx",
      "/api\\x",
      "/api?x=1",
      "/api#x",
      "/api/../x",
      "/api/./x",
      "api/pagaqr",
      "",
    ]) {
      expect(isLocalBasePath(rejected), rejected).toBe(false);
    }
  });

  it("sends the order id as a single path segment", () => {
    expect(statusRequest("/api/pagaqr", "a/b?c").url).toBe("/api/pagaqr/orders/a%2Fb%3Fc/status");
    expect(qrUrl("/api/pagaqr", ORDER, 2)).toBe(`/api/pagaqr/orders/${ORDER}/qr?r=2`);
  });

  it("sends every request same-origin, without redirects or cache", async () => {
    const double = createContractDouble();
    double.respondWith("charge-qr");
    double.respondWith("status-pending");
    const charge = chargeRequest("/api/pagaqr", { orderId: ORDER, orderVersion: 3, channel: "qr" });
    const status = statusRequest("/api/pagaqr", ORDER);
    await double.fetch(charge.url, charge.init);
    await double.fetch(status.url, status.init);
    expect(double.requests).toHaveLength(2);
    for (const request of double.requests) {
      expect(request.url.startsWith("/api/pagaqr/")).toBe(true);
      expect(request.init).toMatchObject({
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
      });
    }
    expect(double.requests[0]).toMatchObject({
      method: "POST",
      body: { orderId: ORDER, orderVersion: 3, channel: "qr" },
    });
    expect(double.requests[1]).toMatchObject({ method: "GET" });
  });
});

describe("contract double", () => {
  it("records every request the component sends", async () => {
    const double = createContractDouble();
    double.respondWith("charge-push-sent");
    const request = chargeRequest("/api/pagaqr", {
      orderId: ORDER,
      orderVersion: 3,
      channel: "push",
      phone: "5512345678",
    });
    const response = await double.fetch(request.url, request.init);
    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ kind: "push_sent", expiresAt: "2026-12-08T18:04:30.000Z" });
    expect(double.requests[0]?.body).toEqual({
      orderId: ORDER,
      orderVersion: 3,
      channel: "push",
      phone: "5512345678",
    });
  });

  it("resolves a held response when the test decides", async () => {
    const double = createContractDouble();
    const held = double.hold();
    let settled = false;
    const pending = double.fetch("/api/pagaqr/orders/x/status").then((r) => {
      settled = true;
      return r;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    held.resolve("status-paid");
    expect((await pending).status).toBe(200);
  });

  it("serves the consumer-only failures", async () => {
    const double = createContractDouble();
    double.respondWith("network-down");
    await expect(double.fetch("/api/pagaqr/orders/x/status")).rejects.toThrow(TypeError);
    double.respondWith("invalid-json");
    await expect((await double.fetch("/api/pagaqr/orders/x/status")).json()).rejects.toThrow();
    double.respondWith("unknown-code");
    expect(await (await double.fetch("/api/pagaqr/orders/x/status")).json()).toEqual({
      error: "something_new",
    });
  });
});
