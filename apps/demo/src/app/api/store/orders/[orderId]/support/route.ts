import { orderRepository } from "../../../../../../store/instance";
import { createOrderSupportRoute } from "../../../../../../store/order-support";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = createOrderSupportRoute(orderRepository);
