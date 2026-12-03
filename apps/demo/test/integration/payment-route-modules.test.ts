import { describe, expect, test } from "vitest";

const ROUTES = {
  charge: () => import("../../src/app/api/pagaqr/charge/route"),
  status: () => import("../../src/app/api/pagaqr/orders/[orderId]/status/route"),
  qr: () => import("../../src/app/api/pagaqr/orders/[orderId]/qr/route"),
  notice: () => import("../../src/app/api/pagaqr/webhooks/pey/route"),
};

describe("the payment routes Next mounts", () => {
  test.each(Object.entries(ROUTES))(
    "never caches a payment response: %s runs on Node, rendered per request",
    async (_name, load) => {
      const route = (await load()) as { runtime?: string; dynamic?: string };
      expect(route.runtime).toBe("nodejs");
      expect(route.dynamic).toBe("force-dynamic");
    },
  );

  test("exposes only the methods of the contract", async () => {
    const methods = async (load: () => Promise<object>) =>
      Object.keys(await load()).filter((key) => /^[A-Z]+$/.test(key));
    expect(await methods(ROUTES.charge)).toEqual(["POST"]);
    expect(await methods(ROUTES.status)).toEqual(["GET"]);
    expect(await methods(ROUTES.qr)).toEqual(["GET"]);
    expect(await methods(ROUTES.notice)).toEqual(["POST"]);
  });
});
