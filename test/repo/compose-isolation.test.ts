import { Pool } from "pg";
import { expect, test } from "vitest";
import { stack } from "../setup/compose-fixture.js";

test("keeps each worktree's stored state isolated", async () => {
  const a = stack();
  const b = stack();
  const aConfig = a.parse();
  const bConfig = b.parse();
  for (const resource of ["volumes", "networks"] as const) {
    const namesA = Object.values(aConfig[resource]).map(({ name }) => name);
    const namesB = Object.values(bConfig[resource]).map(({ name }) => name);
    expect(Object.keys(aConfig[resource]).sort(), resource).toEqual(Object.keys(bConfig[resource]).sort());
    for (const names of [namesA, namesB]) {
      expect(names.length, resource).toBeGreaterThan(0);
      expect(new Set(names).size, resource).toBe(names.length);
      expect(
        names.every((name) => name.length > 0),
        resource,
      ).toBe(true);
    }
    expect(
      namesA.filter((name) => namesB.includes(name)),
      resource,
    ).toEqual([]);
  }
  expect(aConfig.networks["laboratory"]?.driver).toBe("bridge");
  try {
    for (const site of [a, b]) {
      site.run("--profile", "postgres", "up", "-d", "--wait", "--wait-timeout", "60", "postgres");
    }
    const [portA, portB] = [a.port("postgres", 5432), b.port("postgres", 5432)];
    expect(portA).not.toBe(portB);
    expect(portA).not.toBe(55433);
    expect(portB).not.toBe(55433);
    const open = (password: string, port: number) =>
      new Pool({
        host: "127.0.0.1",
        port,
        user: "pagaqr",
        database: "pagaqr_test",
        password,
        connectionTimeoutMillis: 3000,
      });
    const first = open(a.password, portA);
    const second = open(b.password, portB);
    const crossed = open(a.password, portB);
    try {
      for (const [pool, marker] of [
        [first, "first"],
        [second, "second"],
      ] as const) {
        await pool.query("CREATE TABLE isolated_marker (id int PRIMARY KEY, marker text)");
        await pool.query("INSERT INTO isolated_marker (id, marker) VALUES (1, $1)", [marker]);
      }
      expect((await first.query("SELECT marker FROM isolated_marker WHERE id=1")).rows).toEqual([
        { marker: "first" },
      ]);
      expect((await second.query("SELECT marker FROM isolated_marker WHERE id=1")).rows).toEqual([
        { marker: "second" },
      ]);
      await expect(crossed.query("SELECT 1")).rejects.toMatchObject({ code: "28P01" });
      const collision = stack({ PAGAQR_STACK_PG_PORT: String(portA) });
      try {
        const result = collision.attempt("--profile", "postgres", "up", "-d", "postgres");
        expect(result.status).not.toBe(0);
        expect(result.stderr).toMatch(/port.*(allocated|use)|bind.+failed/i);
      } finally {
        collision.stop();
      }
    } finally {
      await first.end();
      await second.end();
      await crossed.end();
    }
  } finally {
    a.stop();
    b.stop();
  }
}, 140_000);

test("selects just the requested engine and declares protocol readiness", () => {
  const fixture = stack();
  const routes = [
    ["postgres", ["pey", "postgres", "shop"]],
    ["mysql", ["mysql"]],
    ["mongodb", ["mongo"]],
    ["dynamodb", ["dynamodb", "dynamodb-ready"]],
  ] as const;
  for (const [profile, services] of routes) {
    expect(fixture.run("--profile", profile, "config", "--services").split(/\r?\n/).sort()).toEqual(services);
  }
  const { services } = fixture.parse();
  expect(services["postgres"]?.image).toBe("postgres:19.0");
  expect(services["mysql"]?.image).toBe("mysql:9.7.4");
  expect(services["mongo"]?.image).toBe("mongo:9.0.8");
  expect(services["dynamodb"]?.image).toBe("amazon/dynamodb-local:3.3.2");
  expect(services["postgres"]?.healthcheck?.test.join(" ")).toContain("SELECT 1");
  expect(services["mysql"]?.healthcheck?.test.join(" ")).toContain("SELECT 1");
  expect(services["mongo"]?.healthcheck?.test.join(" ")).toContain("isWritablePrimary");
  expect(services["dynamodb-ready"]?.healthcheck?.test).toEqual(["CMD", "node", "/probe.mjs"]);
  for (const service of Object.values(services))
    for (const port of service.ports ?? []) {
      expect(port.host_ip).toBe("127.0.0.1");
    }
});
