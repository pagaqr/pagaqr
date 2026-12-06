import { orderRepository } from "../../../../../../store/instance";
import { createPaymentSummaryRoute } from "../../../../../../store/payment-summary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = createPaymentSummaryRoute(orderRepository);
