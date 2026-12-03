import type { OrderResult } from "./orders";

const STATUS = { invalid: 400, not_found: 404, conflict: 409 } as const;

export const badRequest = () => Response.json({ error: "invalid" }, { status: 400 });
export const notFound = () => Response.json({ error: "not_found" }, { status: 404 });
export const forbidden = () => Response.json({ error: "forbidden" }, { status: 403 });

/**
 * The store's origin as the browser sees it. Behind Next or a proxy, `request.url` may carry an internal host, so the
 * public one comes from the forwarded host and scheme, or the Host header.
 */
export function publicOrigin(request: Request): string {
  const url = new URL(request.url);
  const first = (value: string | null) => value?.split(",")[0]?.trim() || undefined;
  const host =
    first(request.headers.get("x-forwarded-host")) ?? first(request.headers.get("host")) ?? url.host;
  const scheme = first(request.headers.get("x-forwarded-proto")) ?? url.protocol.replace(":", "");
  return `${scheme}://${host}`;
}

/** Whether the store is served over HTTPS as the browser sees it. */
export const isHttps = (request: Request) => publicOrigin(request).split(":")[0] === "https";

/** A change to an order comes from the store's own pages: the browser's Origin must be the store's, exactly. */
export const fromStore = (request: Request) => request.headers.get("Origin") === publicOrigin(request);

/** Translates a domain result to HTTP; errors never echo the input back. */
export function toResponse(result: OrderResult, okStatus: number): Response {
  if (result.ok) return Response.json(result.value, { status: okStatus });
  if (result.error.kind === "not_found") return notFound();
  return Response.json({ error: result.error.kind }, { status: STATUS[result.error.kind] });
}
