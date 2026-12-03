import { describe, expect, test } from "vitest";
import { expectContract } from "../support/checkout-contract";

const ROUTES = {
  charge: () => import("../../src/app/api/pagaqr/charge/route"),
  status: () => import("../../src/app/api/pagaqr/orders/[orderId]/status/route"),
  qr: () => import("../../src/app/api/pagaqr/orders/[orderId]/qr/route"),
  timeline: () => import("../../src/app/api/pagaqr/orders/[orderId]/timeline/route"),
  notice: () => import("../../src/app/api/pagaqr/webhooks/pey/route"),
  cron: () => import("../../src/app/api/pagaqr/cron/route"),
};
const ALLOWED = {
  charge: "POST",
  status: "GET",
  qr: "GET",
  timeline: "GET",
  notice: "POST",
  cron: "GET",
} as const;
// The methods the App Router hands to a route module. Any other one (TRACE, CONNECT, a custom verb) never reaches the
// module: Next's server rejects it first, which the HTTP run against `next start` covers.
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;

describe("the payment routes Next mounts", () => {
  test.each(Object.entries(ROUTES))(
    "never caches a payment response: %s runs on Node, rendered per request",
    async (_name, load) => {
      const route = (await load()) as { runtime?: string; dynamic?: string };
      expect(route.runtime).toBe("nodejs");
      expect(route.dynamic).toBe("force-dynamic");
    },
  );

  test.each(Object.entries(ALLOWED))(
    "answers 405 with Allow and no-store to every method outside the contract: %s",
    async (name, allow) => {
      const route = (await ROUTES[name as keyof typeof ROUTES]()) as Record<string, unknown>;
      for (const method of METHODS.filter((m) => m !== allow)) {
        const handle = route[method];
        expect(typeof handle, `${name} ${method}`).toBe("function");
        const response = await (handle as (r: Request) => Promise<Response>)(
          new Request("http://localhost:3000/x", { method }),
        );
        expect(response.status, `${name} ${method}`).toBe(405);
        expect(response.headers.get("Allow")).toBe(allow);
        expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      }
    },
  );

  test("refuses another method exactly as the buyer checkout expects", async () => {
    const charge = (await ROUTES.charge()).GET();
    await expectContract(charge, "charge-method-not-allowed");
    const status = (await ROUTES.status()).POST();
    await expectContract(status, "status-method-not-allowed");
  });
});
