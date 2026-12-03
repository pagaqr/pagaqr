import { NextRequest } from "next/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { proxy, securityHeaders } from "../../src/proxy";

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
  });
  // Next renders with the request's policy: the same one, nonce included, goes into the request it forwards.
  expect(response.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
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
    expect(page("http://localhost:3000/api/pagaqr/charge").headers.get("Content-Security-Policy")).toBeNull();
  });

  test("asks for HTTPS only on an HTTPS store", () => {
    expect(page().headers.get("Strict-Transport-Security")).toBeNull();
    const secure = page("http://internal/pedido/x", { "x-forwarded-proto": "https" });
    expect(secure.headers.get("Strict-Transport-Security")).toBe("max-age=31536000; includeSubDomains");
    expect(policyOf(secure)).toContain("upgrade-insecure-requests");
    expect(securityHeaders({ dev: false, https: false })["Strict-Transport-Security"]).toBeUndefined();
  });
});
