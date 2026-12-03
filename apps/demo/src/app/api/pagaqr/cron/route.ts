import { createCronHandler } from "../../../../pagaqr/cron";
import { methodNotAllowed } from "../../../../pagaqr/handlers";
import { payments } from "../../../../pagaqr/payments";
import { orderRepository } from "../../../../store/instance";

// Payments run on Node and are never cached or prerendered.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = createCronHandler({
  loader: payments,
  secret: () => process.env["CRON_SECRET"],
  fulfill: (orderId) => orderRepository.markFulfilled(orderId),
});

// Every other method answers 405 with Allow; Next's own 405 carries neither Allow nor no-store.
const refuse = methodNotAllowed("GET");
export const HEAD = refuse;
export const POST = refuse;
export const PUT = refuse;
export const PATCH = refuse;
export const DELETE = refuse;
export const OPTIONS = refuse;
