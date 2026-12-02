import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

const profile = process.env.TEST_PROFILE ?? "ligero";
const workers = { rapido: 1, eficiente: 1, ligero: 1 };
if (!Object.hasOwn(workers, profile)) throw new Error("Unknown TEST_PROFILE");
const requested = Number(process.env.VITEST_MAX_WORKERS ?? workers[profile]);
if (!Number.isSafeInteger(requested) || requested < 1) throw new Error("Invalid VITEST_MAX_WORKERS");

export default defineConfig({
  test: {
    maxWorkers: Math.min(requested, Math.max(1, availableParallelism() - 1)),
    include: ["tests/*.test.mjs"],
  },
});
