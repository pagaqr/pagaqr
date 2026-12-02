import type { ClockPort, OrderId } from "../../ports/outbound.js";

export interface FetchQrMaterial {
  readonly chargeId: string;
  readonly payload: string;
  readonly image?: string;
  readonly expiresAtMs: number;
}

/** Stores the QR material for an order. Shared deployments can supply a store with a TTL. */
export interface FetchQrStore {
  get(orderId: OrderId): FetchQrMaterial | undefined | Promise<FetchQrMaterial | undefined>;
  put(orderId: OrderId, material: FetchQrMaterial): void | Promise<void>;
}

const MAX_ACTIVE_IMAGES = 256;

export function createInstanceQrStore(clock: ClockPort): FetchQrStore {
  // Local default: images are bounded and expire on access. Supply a shared store across instances.
  const images = new Map<OrderId, FetchQrMaterial>();
  function prune() {
    const now = clock.now().getTime();
    for (const [key, material] of images) if (material.expiresAtMs <= now) images.delete(key);
  }
  return {
    get(orderId) {
      prune();
      return images.get(orderId);
    },
    put(orderId, material) {
      prune();
      images.delete(orderId);
      images.set(orderId, material);
      if (images.size > MAX_ACTIVE_IMAGES) {
        const oldest = images.keys().next().value;
        if (oldest !== undefined) images.delete(oldest);
      }
    },
  };
}
