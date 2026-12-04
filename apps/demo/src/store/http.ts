import { publicStoreOrigin } from "../pagaqr/origin";
import type { OrderResult } from "./orders";

const STATUS = { invalid: 400, not_found: 404, conflict: 409 } as const;

export const badRequest = () => Response.json({ error: "invalid" }, { status: 400 });
export const notFound = () => Response.json({ error: "not_found" }, { status: 404 });
export const forbidden = () => Response.json({ error: "forbidden" }, { status: 403 });

/** HTTPS refers to the configured public origin, regardless of the proxy's internal transport. */
export const isHttps = (request: Request) => publicStoreOrigin(request)?.startsWith("https:") === true;

/** A write accepts the Origin of the store's own pages, chosen by deployment configuration. */
export function fromStore(request: Request): boolean {
  const origin = publicStoreOrigin(request);
  return origin !== undefined && request.headers.get("Origin") === origin;
}

/** Translates a domain result to HTTP; errors never echo the input back. */
export function toResponse(result: OrderResult, okStatus: number): Response {
  if (result.ok) return Response.json(result.value, { status: okStatus });
  if (result.error.kind === "not_found") return notFound();
  return Response.json({ error: result.error.kind }, { status: STATUS[result.error.kind] });
}
