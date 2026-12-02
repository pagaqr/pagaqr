import { orderService } from "./instance";
import { createOrderRoutes } from "./order-routes";

export const orderRoutes = createOrderRoutes(orderService);
