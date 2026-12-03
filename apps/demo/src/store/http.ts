import type { OrderResult } from "./orders";

const STATUS = { invalid: 400, not_found: 404, conflict: 409 } as const;

export const badRequest = () => Response.json({ error: "invalid" }, { status: 400 });
export const notFound = () => Response.json({ error: "not_found" }, { status: 404 });
export const forbidden = () => Response.json({ error: "forbidden" }, { status: 403 });

/** A change to an order comes from the store's own pages: the browser's Origin must be the store's, exactly. */
export const fromStore = (request: Request) => request.headers.get("Origin") === new URL(request.url).origin;

/** Translates a domain result to HTTP; errors never echo the input back. */
export function toResponse(result: OrderResult, okStatus: number): Response {
  if (result.ok) return Response.json(result.value, { status: okStatus });
  if (result.error.kind === "not_found") return notFound();
  return Response.json({ error: result.error.kind }, { status: STATUS[result.error.kind] });
}
