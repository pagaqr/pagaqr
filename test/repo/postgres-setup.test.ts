import { expect, test, vi } from "vitest";
import { assertTestTarget, isolatedDatabase } from "../setup/postgres.js";

test("fails loudly when the test Postgres is not reachable", async () => {
  vi.stubEnv("PAGAQR_TEST_DATABASE_URL", "postgres://pagaqr:x@127.0.0.1:1/pagaqr_test");
  try {
    await expect(isolatedDatabase()).rejects.toThrow(/not reachable/);
  } finally {
    vi.unstubAllEnvs();
  }
});

test("accepts only a loopback test database", () => {
  expect(() => assertTestTarget("postgres://pagaqr:x@127.0.0.1:55432/pagaqr_test")).not.toThrow();
  expect(() => assertTestTarget("postgres://pagaqr:x@localhost:55433/pagaqr_test")).not.toThrow();
});

test("refuses a database that is not marked as a test database", () => {
  expect(() => assertTestTarget("postgres://pagaqr:x@127.0.0.1:55432/pagaqr")).toThrow(/test database/);
  expect(() => assertTestTarget("postgres://pagaqr:x@127.0.0.1:55432/shop_test")).toThrow(/test database/);
});

test("refuses a host that is not the local machine", () => {
  expect(() => assertTestTarget("postgres://pagaqr:x@db.example.com:5432/pagaqr_test")).toThrow(/local/);
  expect(() => assertTestTarget("postgres://pagaqr:x@10.0.0.5:5432/pagaqr_test")).toThrow(/local/);
});

test("refuses a missing or malformed URL with a clear message", () => {
  expect(() => assertTestTarget(undefined)).toThrow(/PAGAQR_TEST_DATABASE_URL/);
  expect(() => assertTestTarget("not a url")).toThrow(/PAGAQR_TEST_DATABASE_URL/);
  expect(() => assertTestTarget("mysql://pagaqr:x@127.0.0.1:3306/pagaqr_test")).toThrow(
    /PAGAQR_TEST_DATABASE_URL/,
  );
});

test("refuses a test URL that redirects its target with parameters", () => {
  for (const url of [
    "postgres://pagaqr:x@127.0.0.1:55432/pagaqr_test?host=db.example.com",
    "postgres://pagaqr:x@127.0.0.1:55432/pagaqr_test?port=5432",
  ]) {
    expect(() => assertTestTarget(url)).toThrow(/parameters/);
  }
});
