import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { config, proxy, securityHeaders } from "../../src/proxy";

const page = (url = "http://localhost:3000/pedido/x", headers: Record<string, string> = {}) =>
  proxy(new NextRequest(url, { headers }));
const policyOf = (response: Response) => response.headers.get("Content-Security-Policy") ?? "";
const directives = (policy: string): Record<string, string> =>
  Object.fromEntries(
    policy.split("; ").map((d): [string, string] => [d.split(" ")[0] ?? "", d.split(" ").slice(1).join(" ")]),
  );

afterEach(() => {
  vi.unstubAllEnvs();
});

// Acceptance: every document gets a strict policy with a fresh nonce that also reaches its render.
test("gives each document a strict policy whose nonce also reaches the render", () => {
  const response = page();
  const policy = policyOf(response);
  const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
  expect(nonce).toBeDefined();
  expect(directives(policy)).toEqual({
    "default-src": "'self'",
    "script-src": `'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src": `'self' 'nonce-${nonce}'`,
    "img-src": "'self'",
    "connect-src": "'self'",
    "font-src": "'self'",
    "worker-src": "'none'",
    "object-src": "'none'",
    "base-uri": "'none'",
    "form-action": "'self'",
    "frame-ancestors": "'none'",
    "report-to": "pagaqr",
    "report-uri": "/api/security/csp",
  });
  // Next renders with the request's policy: the same one, nonce included, goes into the request it forwards.
  expect(response.headers.get("x-middleware-request-content-security-policy")).toBe(policy);

  const nextResponse = page();
  const nextPolicy = policyOf(nextResponse);
  const nextNonce = /'nonce-([^']+)'/.exec(nextPolicy)?.[1];
  expect(nextNonce).toBeDefined();
  expect(nextNonce).not.toBe(nonce);
  expect(nextResponse.headers.get("x-middleware-request-content-security-policy")).toBe(nextPolicy);
});

describe("the security headers of the store", () => {
  test("never allows inline scripts without the nonce", () => {
    const script = directives(policyOf(page()))["script-src"] ?? "";
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
  });

  test("draws a new nonce for every document", () => {
    const nonces = new Set(Array.from({ length: 1000 }, () => /'nonce-([^']+)'/.exec(policyOf(page()))?.[1]));
    expect(nonces.size).toBe(1000);
  });

  test("allows evaluated code only on the development server", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(directives(policyOf(page()))["script-src"]).toContain("'unsafe-eval'");
  });

  test("sends the same-origin referrer policy, nosniff and the permissions policy everywhere", () => {
    for (const response of [page(), page("http://localhost:3000/api/pagaqr/charge")]) {
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(response.headers.get("Referrer-Policy")).toBe("same-origin");
      expect(response.headers.get("Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
    }
  });

  test("keeps the page policy off the API routes", () => {
    const policy = policyOf(page("http://localhost:3000/api/pagaqr/charge"));
    expect(policy).not.toContain("script-src");
    expect(policy).not.toContain("nonce-");
  });

  test("asks for HTTPS only on an HTTPS store", () => {
    expect(page().headers.get("Strict-Transport-Security")).toBeNull();
    expect(
      page("http://internal/pedido/x", { "x-forwarded-proto": "https" }).headers.get(
        "Strict-Transport-Security",
      ),
    ).toBeNull();
    vi.stubEnv("PAGAQR_STORE_ORIGIN", "https://demo.example.mx");
    const secure = page("http://internal/pedido/x", { "x-forwarded-proto": "http" });
    expect(secure.headers.get("Strict-Transport-Security")).toBe("max-age=31536000; includeSubDomains");
    expect(policyOf(secure)).toContain("upgrade-insecure-requests");
    expect(securityHeaders({ dev: false, https: false })["Strict-Transport-Security"]).toBeUndefined();
  });
});

describe("which requests the proxy covers", () => {
  // Next's own evaluator of the proxy config, the one that decides whether the proxy runs for a request.
  const covered = (path: string, headers: Record<string, string> = {}) =>
    unstable_doesMiddlewareMatch({ config, url: `http://localhost:3000${path}`, headers });
  const PREFETCH = { "next-router-prefetch": "1", purpose: "prefetch" };

  test("covers documents, API routes and prefetches, and only skips Next's static files", () => {
    for (const path of ["/", "/pedido/AbCdEfGhIjKlMnOpQrStUv", "/api/pagaqr/charge", "/carrito"])
      expect(covered(path), path).toBe(true);
    for (const path of ["/_next/static/chunk.js", "/_next/image", "/favicon.ico"])
      expect(covered(path), path).toBe(false);
    expect(covered("/carrito", PREFETCH), "prefetch of a page").toBe(true);
    expect(covered("/api/pagaqr/charge", PREFETCH), "prefetch headers on an API route").toBe(true);
    const prefetch = page("http://localhost:3000/carrito", PREFETCH);
    expect(prefetch.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});

test("gives API responses a framing policy without a document nonce", () => {
  const response = page("http://localhost:3000/api/pagaqr/charge");
  expect(policyOf(response)).toBe("frame-ancestors 'none'");
  expect(response.headers.get("x-middleware-request-content-security-policy")).toBeNull();
});

test("announces the same-origin endpoint for browser policy reports", () => {
  vi.stubEnv("PAGAQR_STORE_ORIGIN", "https://demo.example.mx");
  const response = page("http://internal/pedido/x");
  const policy = directives(policyOf(response));
  expect(policy["report-to"]).toBe("pagaqr");
  expect(policy["report-uri"]).toBe("/api/security/csp");
  expect(response.headers.get("Reporting-Endpoints")).toBe(
    'pagaqr="https://demo.example.mx/api/security/csp"',
  );
});
