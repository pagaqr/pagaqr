import { createCronHandler } from "../../../../pagaqr/cron";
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
