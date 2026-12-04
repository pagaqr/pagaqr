import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { noticeMeasurements, withLoadReport } from "../setup/load-report.js";

test("meters both measured request paths through the load reporter", () => {
  const runner = readFileSync(new URL("./docker-load.test.ts", import.meta.url), "utf8");
  expect(runner).toContain('measure("checkout"');
  expect(runner).toContain('measure("notice"');
});

test("reports a failed request with prior samples and keeps the error observable", async () => {
  const publish = vi.fn();
  const failure = new Error("synthetic notice returned 503");
  const result = withLoadReport(
    { orders: 2, concurrency: 2 },
    async (measure) => {
      await measure("checkout", () =>
        Promise.resolve([
          { durationMs: 65, passed: true },
          { durationMs: 10, passed: true },
        ]),
      );
      await measure("notice", () => Promise.resolve(noticeMeasurements({ deliveries: [200, 200] }, "14,12")));
      await measure("notice", () => Promise.reject(failure));
    },
    publish,
  );
  await expect(result).rejects.toBe(failure);
  expect(publish).toHaveBeenCalledExactlyOnceWith({
    orders: 2,
    concurrency: 2,
    checkout: { samples: 2, p50Ms: 10, p95Ms: 65 },
    notice: { samples: 2, p50Ms: 12, p95Ms: 14 },
    errors: { checkout: 0, notice: 0, noticeControl: 1 },
  });
});

test("reports each webhook delivery in a partially failed batch", async () => {
  for (const statuses of [
    [200, 503],
    [503, 503],
  ]) {
    const errors = statuses.filter((status) => status !== 200).length;
    const publish = vi.fn();
    const result = withLoadReport(
      { orders: 1, concurrency: 1 },
      (measure) =>
        measure("notice", () => Promise.resolve(noticeMeasurements({ deliveries: statuses }, "10,11"))),
      publish,
    );
    await expect(result).rejects.toThrow("A synthetic delivery failed");
    expect(publish).toHaveBeenCalledExactlyOnceWith({
      orders: 1,
      concurrency: 1,
      checkout: { samples: 0, p50Ms: null, p95Ms: null },
      notice: { samples: 2 - errors, p50Ms: errors === 1 ? 10 : null, p95Ms: errors === 1 ? 10 : null },
      errors: { checkout: 0, notice: errors, noticeControl: 0 },
    });
  }
});
