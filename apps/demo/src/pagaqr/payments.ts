import "server-only";
import { orderService, orderSnapshots } from "../store/instance";
import {
  migrateStore,
  readPostgresOrderSnapshot,
  schemaPrepared,
  verifyStoreSchema,
} from "../store/postgres-orders";
import { createOrderAccess } from "./access";
import { startPayments, type Payments } from "./compose";
import { createPaymentsLoader, type PaymentsLoader } from "./loader";

// Next loads each route as its own module graph: the loader lives on globalThis so one instance composes once.
const holder = globalThis as typeof globalThis & { __pagaqrDemoPayments?: PaymentsLoader<Payments> };

export const payments = (holder.__pagaqrDemoPayments ??= createPaymentsLoader({
  env: () => process.env,
  start: (config) => {
    const prepared = schemaPrepared(process.env);
    return startPayments(config, {
      orders: orderSnapshots,
      authorizeOrderAccess: createOrderAccess((id) => orderService.ownerOf(id)),
      schemaPrepared: prepared,
      migrateStore: prepared ? verifyStoreSchema : migrateStore,
      readOrderSnapshot: readPostgresOrderSnapshot,
    });
  },
}));
