import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { withLoadReport } from "../setup/load-report.js";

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
      await measure("checkout", () => Promise.resolve([65, 10]));
      await measure("notice", () => Promise.resolve([14, 12]));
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
    errors: { checkout: 0, notice: 1 },
  });
});
