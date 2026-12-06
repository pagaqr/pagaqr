import { methodNotAllowed } from "../../../pagaqr/handlers";
import { unavailableResponse } from "../../../pagaqr/loader";
import { payments } from "../../../pagaqr/payments";
import { ORDER_IDEMPOTENCY } from "../../../store/order-id";

// A container platform asks this before sending traffic: never cached, never prerendered.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Healthy only when the payments composed and their database answers; the body never names why not. */
export async function GET(): Promise<Response> {
  try {
    const { pool } = await payments.get();
    await pool.query("SELECT 1");
  } catch (cause) {
    return unavailableResponse(cause);
  }
  return Response.json(
    { status: "ok" },
    {
      headers: {
        "Cache-Control": "private, no-store",
        [ORDER_IDEMPOTENCY.header]: ORDER_IDEMPOTENCY.version,
      },
    },
  );
}

const refuse = methodNotAllowed("GET");
export const HEAD = refuse;
export const POST = refuse;
export const PUT = refuse;
export const PATCH = refuse;
export const DELETE = refuse;
export const OPTIONS = refuse;
