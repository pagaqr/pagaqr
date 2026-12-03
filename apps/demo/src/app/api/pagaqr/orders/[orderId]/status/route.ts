import { createPaymentHandlers } from "../../../../../../pagaqr/handlers";
import { payments } from "../../../../../../pagaqr/payments";

// Payments run on Node and are never cached or prerendered.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handlers = createPaymentHandlers(payments);

export const GET = handlers.status;
