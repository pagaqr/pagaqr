import { NextResponse, type NextRequest } from "next/server";

/** The headers every response of the store carries; the page policy only on documents. */
export function securityHeaders(options: {
  readonly nonce?: string;
  readonly dev: boolean;
  readonly https: boolean;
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
      ...(options.https ? ["upgrade-insecure-requests"] : []),
    ].join("; ");
  }
  return headers;
}

const isDocument = (pathname: string) => !pathname.startsWith("/api/") && !pathname.startsWith("/_next/");

/**
 * Gives every document a fresh nonce: Next reads it from the request's policy to sign its own scripts, and the same
 * policy goes back on the response.
 */
export function proxy(request: NextRequest): NextResponse {
  const https =
    (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "")) === "https";
  const dev = process.env.NODE_ENV === "development";
  const nonce = isDocument(request.nextUrl.pathname)
    ? Buffer.from(crypto.randomUUID()).toString("base64")
    : undefined;
  const headers = securityHeaders({ ...(nonce === undefined ? {} : { nonce }), dev, https });
  const forwarded = new Headers(request.headers);
  const policy = headers["Content-Security-Policy"];
  if (policy !== undefined) forwarded.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers: forwarded } });
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}

export const config = {
  // Everything but Next's own static files; prefetches carry no document of their own.
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
