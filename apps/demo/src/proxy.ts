import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { publicStoreOrigin } from "./pagaqr/origin";

/** The headers every response of the store carries; the page policy only on documents. */
export function securityHeaders(options: {
  readonly nonce?: string;
  readonly dev: boolean;
  readonly https: boolean;
  readonly origin?: string;
  readonly api?: boolean;
}) {
  const headers: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    // same-origin, not no-referrer: a same-origin fetch under no-referrer may send `Origin: null`, and the payment
    // routes refuse a charge without the store's exact origin.
    "Referrer-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  };
  if (options.https) headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  if (options.nonce !== undefined) {
    const n = `'nonce-${options.nonce}'`;
    headers["Content-Security-Policy"] = [
      "default-src 'self'",
      // Next's development server evaluates code for hot reload; production never allows it.
      `script-src 'self' ${n} 'strict-dynamic'${options.dev ? " 'unsafe-eval'" : ""}`,
      `style-src 'self' ${n}`,
      "img-src 'self'",
      "connect-src 'self'",
      "font-src 'self'",
      "worker-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "report-to pagaqr",
      "report-uri /api/security/csp",
      ...(options.https ? ["upgrade-insecure-requests"] : []),
    ].join("; ");
    if (options.origin !== undefined) {
      headers["Reporting-Endpoints"] = `pagaqr="${new URL("/api/security/csp", options.origin).href}"`;
    }
  } else if (options.api) headers["Content-Security-Policy"] = "frame-ancestors 'none'";
  return headers;
}

const isDocument = (pathname: string) => !pathname.startsWith("/api/") && !pathname.startsWith("/_next/");

/**
 * Gives every document a fresh nonce: Next reads it from the request's policy to sign its own scripts, and the same
 * policy goes back on the response.
 */
export function proxy(request: NextRequest): NextResponse {
  const origin = publicStoreOrigin(request);
  const https = origin?.startsWith("https:") === true;
  const dev = process.env.NODE_ENV === "development";
  const nonce = isDocument(request.nextUrl.pathname)
    ? Buffer.from(crypto.randomUUID()).toString("base64")
    : undefined;
  const headers = securityHeaders({
    ...(nonce === undefined ? {} : { nonce }),
    ...(origin === undefined ? {} : { origin }),
    api: request.nextUrl.pathname.startsWith("/api/"),
    dev,
    https,
  });
  const forwarded = new Headers(request.headers);
  const policy = headers["Content-Security-Policy"];
  if (nonce !== undefined && policy !== undefined) forwarded.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers: forwarded } });
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}

export const config = {
  // Everything but Next's own static files. Prefetches included: they too must carry the general headers.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
