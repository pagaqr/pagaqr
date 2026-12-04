import { writeFileSync } from "node:fs";
import { expect, test } from "vitest";
import { stack } from "../setup/compose-fixture.js";

const ORDERS = Array.from(
  { length: 12 },
  (_, index) => "ord_compose_fixture_" + String(index + 1).padStart(10, "0"),
);
const PARALLEL = 2;

function latency(samples: readonly number[]) {
  expect(samples.length).toBeGreaterThan(0);
  expect(samples.every((sample) => Number.isFinite(sample) && sample >= 0)).toBe(true);
  const ordered = [...samples].sort((a, b) => a - b);
  const percentile = (fraction: number) => ordered[Math.ceil(ordered.length * fraction) - 1];
  return { samples: ordered.length, p50Ms: percentile(0.5), p95Ms: percentile(0.95) };
}

async function inPairs<T>(items: readonly T[], run: (item: T) => Promise<void>) {
  for (let offset = 0; offset < items.length; offset += PARALLEL) {
    await Promise.all(items.slice(offset, offset + PARALLEL).map(run));
  }
}

test("measures bounded checkout and signed notice traffic on an isolated stack", async () => {
  const fixture = stack();
  const checkoutMs: number[] = [];
  const noticeMs: number[] = [];
  const send = (port: number, route: string, init: RequestInit) =>
    fetch(`http://127.0.0.1:${port}${route}`, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(7000),
    });

  try {
    fixture.run("--profile", "postgres", "up", "-d", "--no-build", "--wait", "--wait-timeout", "60");
    const shop = fixture.port("shop", 3000);
    const pey = fixture.port("pey", 3002);
    await inPairs(ORDERS, async (orderId) => {
      const started = performance.now();
      const response = await send(shop, "/checkout", {
        method: "POST",
        headers: { origin: "http://shop:3000", "content-type": "application/json" },
        body: JSON.stringify({ orderId, orderVersion: 1, channel: "qr" }),
      });
      expect(response.status, "synthetic checkout").toBe(201);
      await response.arrayBuffer();
      checkoutMs.push(performance.now() - started);
    });
    const sql = (...fields: string[]) =>
      fixture.run("exec", "-T", "postgres", "psql", "-U", "pagaqr", "-d", "pagaqr_test", "-Atqc", ...fields);
    const chargeIds = sql("SELECT charge_id FROM pagaqr_attempts ORDER BY order_id").split(/\r?\n/);
    expect(chargeIds).toHaveLength(ORDERS.length);
    expect(chargeIds.every((id) => /^[0-9a-f]{10}$/.test(id))).toBe(true);
    await inPairs(chargeIds, async (chargeId) => {
      const response = await send(pey, "/pay/" + chargeId, {
        method: "POST",
        headers: { authorization: "Bearer " + fixture.control },
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ deliveries: [200, 200] });
      const durations = response.headers.get("x-pagaqr-fixture-notice-ms");
      expect(durations).toMatch(/^\d+(?:\.\d+)?,\d+(?:\.\d+)?$/);
      noticeMs.push(...(durations ?? "").split(",").map(Number));
    });
    expect(sql("SELECT count(*) FROM pagaqr_confirmations")).toBe(String(ORDERS.length));
    expect(noticeMs).toHaveLength(ORDERS.length * 2);
    const summary = {
      orders: ORDERS.length,
      concurrency: PARALLEL,
      checkout: latency(checkoutMs),
      notice: latency(noticeMs),
    };
    const report = process.env["PAGAQR_LOAD_REPORT"];
    if (report) writeFileSync(report, JSON.stringify(summary, null, 2) + "\n");
    console.info("Bounded synthetic payment baseline: " + JSON.stringify(summary));
  } finally {
    fixture.stop();
  }
}, 150_000);
