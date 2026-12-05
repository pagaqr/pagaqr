import { request as httpRequest } from "node:http";
import express from "express";
import { createSafeLogger } from "pagaqr";
import { createFetchRoutes } from "pagaqr/fetch";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createExpressHandler } from "../../src/index.js";
import { listen, openShop, ORIGIN, send, type Server, type Shop } from "./support/shop.js";

// The bridge keeps the HTTP contract of the Fetch routes: same status, headers and bytes.

const MINE = "order-mine";
const THEIRS = "order-theirs";
const TWIN = "order-twin";
let shop: Shop;
let server: Server | undefined;

beforeEach(async () => {
  shop = await openShop([MINE, THEIRS, TWIN]);
});
afterEach(async () => {
  try {
    await server?.close();
  } finally {
    server = undefined;
    await shop.dispose();
  }
});

function routes() {
  return createFetchRoutes(shop.pagaqr, {
    storeOrigin: ORIGIN,
    // The buyer of THEIRS holds another session: the order exists, but not for this cookie.
    authorizeOrderAccess: (request, orderId) =>
      request.headers.get("cookie") === "session=mine" && orderId !== THEIRS ? { sessionId: "mine" } : false,
    logger: createSafeLogger(() => undefined),
    clock: shop.clock,
  });
}

async function mount(extra?: (app: express.Express) => void) {
  const fetchRoutes = routes();
  const app = express();
  const options = { storeOrigin: ORIGIN };
  app.all("/api/pagaqr/charge", createExpressHandler(fetchRoutes.charge, options));
  app.all(
    "/api/pagaqr/orders/:id/status",
    createExpressHandler<express.Request>(
      (request, req) => fetchRoutes.status(request, String(req.params["id"])),
      options,
    ),
  );
  app.all(
    "/api/pagaqr/orders/:id/qr",
    createExpressHandler<express.Request>(
      (request, req) => fetchRoutes.qr(request, String(req.params["id"])),
      options,
    ),
  );
  extra?.(app);
  server = await listen(app);
  return { port: server.port, fetchRoutes };
}

const BUYER = { cookie: "session=mine" };
const chargeBody = (orderId: string) => JSON.stringify({ orderId, orderVersion: 1, channel: "qr" });
const bytes = (text: string) => new TextEncoder().encode(text);
const contract = (
  status: number,
  headers: Record<string, string | string[] | undefined>,
  body: Uint8Array,
) => ({
  status,
  type: headers["content-type"],
  cache: headers["cache-control"],
  allow: headers["allow"],
  body: Buffer.from(body).toString("base64"),
});
const fetchContract = async (response: Response) =>
  contract(
    response.status,
    Object.fromEntries(response.headers),
    new Uint8Array(await response.arrayBuffer()),
  );

test("answers charge, status and QR exactly as the Fetch routes do", async () => {
  const { port, fetchRoutes } = await mount();
  const headers = { ...BUYER, origin: ORIGIN, "content-type": "application/json" };
  const charged = await send(port, {
    method: "POST",
    path: "/api/pagaqr/charge",
    headers,
    segments: [bytes(chargeBody(MINE))],
  });
  const twin = await fetchRoutes.charge(
    new Request(ORIGIN + "/api/pagaqr/charge", { method: "POST", headers, body: chargeBody(TWIN) }),
  );
  expect(charged.status).toBe(201);
  expect(contract(charged.status, charged.headers, charged.body)).toEqual(await fetchContract(twin));

  for (const kind of ["status", "qr"] as const) {
    const path = `/api/pagaqr/orders/${MINE}/${kind}`;
    const viaExpress = await send(port, { method: "GET", path, headers: BUYER });
    const viaFetch = await fetchRoutes[kind](new Request(ORIGIN + path, { headers: BUYER }), MINE);
    expect(viaExpress.status, kind).toBe(200);
    expect(contract(viaExpress.status, viaExpress.headers, viaExpress.body), kind).toEqual(
      await fetchContract(viaFetch),
    );
  }
});

test("serves the QR as intact PNG bytes that are never cached", async () => {
  const { port, fetchRoutes } = await mount();
  const headers = { ...BUYER, origin: ORIGIN, "content-type": "application/json" };
  await send(port, {
    method: "POST",
    path: "/api/pagaqr/charge",
    headers,
    segments: [bytes(chargeBody(MINE))],
  });
  const path = `/api/pagaqr/orders/${MINE}/qr`;
  const png = await send(port, { method: "GET", path, headers: BUYER });
  const direct = new Uint8Array(
    await (await fetchRoutes.qr(new Request(ORIGIN + path, { headers: BUYER }), MINE)).arrayBuffer(),
  );
  expect(png.headers["content-type"]).toBe("image/png");
  expect(png.headers["cache-control"]).toBe("private, no-store");
  expect(png.body.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.body.equals(Buffer.from(direct))).toBe(true);
});

test("answers another session's order with the same opaque 404 as a missing one", async () => {
  const { port } = await mount();
  const foreign = await send(port, {
    method: "GET",
    path: `/api/pagaqr/orders/${THEIRS}/status`,
    headers: BUYER,
  });
  const missing = await send(port, { method: "GET", path: "/api/pagaqr/orders/nope/status", headers: BUYER });
  expect(foreign.status).toBe(404);
  expect(contract(foreign.status, foreign.headers, foreign.body)).toEqual(
    contract(missing.status, missing.headers, missing.body),
  );
});

test("answers a rejected method with 405 and its Allow header", async () => {
  const { port } = await mount();
  const charge = await send(port, { method: "GET", path: "/api/pagaqr/charge", headers: BUYER });
  const status = await send(port, {
    method: "POST",
    path: `/api/pagaqr/orders/${MINE}/status`,
    headers: BUYER,
    segments: [bytes("{}")],
  });
  expect([charge.status, charge.headers["allow"]]).toEqual([405, "POST"]);
  expect([status.status, status.headers["allow"]]).toEqual([405, "GET"]);
});

test("keeps every Set-Cookie header of the Fetch response", async () => {
  const { port } = await mount((app) =>
    app.get(
      "/cookies",
      createExpressHandler(
        () => {
          const headers = new Headers();
          headers.append("Set-Cookie", "a=1; Path=/; HttpOnly");
          headers.append("Set-Cookie", "b=2; Path=/; Secure");
          return new Response(null, { status: 204, headers });
        },
        { storeOrigin: ORIGIN },
      ),
    ),
  );
  const answer = await send(port, { method: "GET", path: "/cookies" });
  expect(answer.headers["set-cookie"]).toEqual(["a=1; Path=/; HttpOnly", "b=2; Path=/; Secure"]);
});

test("takes the authority from the configured store origin, not from the Host header", async () => {
  const seen: string[] = [];
  const { port } = await mount((app) =>
    app.get(
      "/whoami",
      createExpressHandler(
        (request) => {
          seen.push(request.url + " " + String(request.headers.get("host")));
          return new Response(null, { status: 204 });
        },
        { storeOrigin: ORIGIN },
      ),
    ),
  );
  await send(port, { method: "GET", path: "/whoami?x=1", headers: { host: "evil.example.test" } });
  const charged = await send(port, {
    method: "POST",
    path: "/api/pagaqr/charge",
    headers: { ...BUYER, origin: ORIGIN, host: "evil.example.test", "content-type": "application/json" },
    segments: [bytes(chargeBody(MINE))],
  });
  expect(seen).toEqual([ORIGIN + "/whoami?x=1 shop.example.test"]);
  expect(charged.status).toBe(201);
});

test("streams the response instead of buffering it", async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const { port } = await mount((app) =>
    app.get(
      "/stream",
      createExpressHandler(
        () =>
          new Response(
            new ReadableStream<Uint8Array>({
              async start(controller) {
                controller.enqueue(bytes("first;"));
                await gate;
                controller.enqueue(bytes("second"));
                controller.close();
              },
            }),
          ),
        { storeOrigin: ORIGIN },
      ),
    ),
  );
  const text = await new Promise<string>((resolve, reject) => {
    httpRequest({ host: "127.0.0.1", port, path: "/stream" }, (incoming) => {
      let all = "";
      incoming.on("data", (chunk: Buffer) => {
        all += chunk.toString();
        if (all === "first;") release();
      });
      incoming.on("end", () => resolve(all));
    })
      .on("error", reject)
      .end();
  });
  expect(text).toBe("first;second");
});

test("answers 413 for a body over the limit even when the route would accept the cut body", async () => {
  const lengths: number[] = [];
  const { port } = await mount((app) =>
    app.post(
      "/echo",
      createExpressHandler(
        async (request) => {
          lengths.push((await request.arrayBuffer()).byteLength);
          return new Response("accepted", { status: 200 });
        },
        { storeOrigin: ORIGIN, maxBodyBytes: 16 },
      ),
    ),
  );
  const atLimit = await send(port, { method: "POST", path: "/echo", segments: [new Uint8Array(16)] });
  const above = await send(port, { method: "POST", path: "/echo", segments: [new Uint8Array(17)] });
  expect(atLimit.status).toBe(200);
  expect(above.status).toBe(413);
  expect(above.headers["cache-control"]).toBe("private, no-store");
  expect(lengths).toEqual([16, 17]);
});
