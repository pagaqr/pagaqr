import { catalog } from "./catalog";
import { createInMemoryOrderRepository, type OrderRepository } from "./order-repository";
import { createOrderService } from "./order-service";
import { createOrderSnapshotPort } from "./order-snapshot";

// The one module that knows the orders live in memory. Next loads route handlers and pages as
// separate module graphs, so the repository is kept on globalThis to be shared by all of them.
const holder = globalThis as typeof globalThis & { __pagaqrDemoOrders?: OrderRepository };
const repository = (holder.__pagaqrDemoOrders ??= createInMemoryOrderRepository());

export const orderService = createOrderService(repository, catalog);
export const orderRepository = repository;
export const orderSnapshots = createOrderSnapshotPort(repository);
