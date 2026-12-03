import { randomUUID } from "node:crypto";
import { inject } from "vitest";
import { docker, dockerResult } from "./docker-stack.js";

export function checkoutRequest(origin = "http://shop:3000"): RequestInit {
  return {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ orderId: "ord_compose_fixture_0000000000", orderVersion: 1, channel: "qr" }),
  };
}

export interface ComposeConfig {
  name: string;
  networks: Record<string, { name: string; driver: string }>;
  volumes: Record<string, { name: string }>;
  services: Record<
    string,
    {
      image: string;
      ports?: { host_ip: string; published: string; target: number }[];
      depends_on?: Record<string, { condition: string }>;
      healthcheck?: { test: string[] };
    }
  >;
}

export function stack(overrides: NodeJS.ProcessEnv = {}) {
  const project = "pagaqr-carril-b-isolation-" + randomUUID().slice(0, 8);
  const images = inject("stackImages");
  const password = project + "-synthetic-db";
  const control = project + "-synthetic-control";
  const env = {
    PAGAQR_STACK_PROJECT: project,
    PAGAQR_STACK_DB_PASSWORD: password,
    PAGAQR_STACK_CONTROL_TOKEN: control,
    PAGAQR_STACK_SHOP_IMAGE: images?.shop,
    PAGAQR_STACK_MOCK_IMAGE: images?.mock,
    ...overrides,
  };
  const prefix = ["compose", "--parallel", "1", "-p", project, "-f", "compose.yaml"];
  function run(...args: string[]): string {
    return docker([...prefix, ...args], env);
  }
  function port(service: string, internal: number): number {
    const value = run("port", service, String(internal));
    const match = /^127\.0\.0\.1:(\d+)$/.exec(value);
    if (!match?.[1]) throw new Error("Fixture port is not bound to loopback");
    return Number(match[1]);
  }
  return {
    project,
    password,
    control,
    run,
    port,
    parse: () => JSON.parse(run("--profile", "*", "config", "--format", "json")) as ComposeConfig,
    attempt: (...args: string[]) => dockerResult([...prefix, ...args], env),
    stop: () => {
      run("--profile", "postgres", "down");
    },
  };
}
