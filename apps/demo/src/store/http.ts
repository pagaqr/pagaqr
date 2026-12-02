import type { OrderResult } from "./orders";

const STATUS = { invalid: 400, not_found: 404, conflict: 409 } as const;

export const badRequest = () => Response.json({ error: "invalid" }, { status: 400 });
export const notFound = () => Response.json({ error: "not_found" }, { status: 404 });

/** Translates a domain result to HTTP; errors never echo the input back. */
export function toResponse(result: OrderResult, okStatus: number): Response {
  if (result.ok) return Response.json(result.value, { status: okStatus });
  if (result.error.kind === "not_found") return notFound();
  return Response.json({ error: result.error.kind }, { status: STATUS[result.error.kind] });
}
