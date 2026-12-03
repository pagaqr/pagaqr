import { createPaymentHandlers, methodNotAllowed } from "../../../../../pagaqr/handlers";
import { payments } from "../../../../../pagaqr/payments";

// Payments run on Node and are never cached or prerendered.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handlers = createPaymentHandlers(payments);

export const POST = handlers.notice;

// Every other method answers 405 with Allow; Next's own 405 carries neither Allow nor no-store.
const refuse = methodNotAllowed("POST");
export const GET = refuse;
export const HEAD = refuse;
export const PUT = refuse;
export const PATCH = refuse;
export const DELETE = refuse;
export const OPTIONS = refuse;
