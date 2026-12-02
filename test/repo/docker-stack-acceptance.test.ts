import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, inject, test } from "vitest";
import { stack } from "../setup/compose-fixture.js";
import { DOCKER_ROOT, docker } from "../setup/docker-stack.js";

test("runs a synthetic checkout through the two container images and confirms exactly once", async () => {
  expect(existsSync(join(DOCKER_ROOT, "compose.yaml"))).toBe(true);
  const images = inject("stackImages");
  const apiKey = "pagaqr-local-test-key";
  const secret = "whsec_" + Buffer.alloc(32, 81).toString("base64");
  const fixture = stack({ PAGAQR_STACK_PEY_API_KEY: apiKey, PAGAQR_STACK_WEBHOOK_SECRET: secret });
  const request = (port: number, endpoint: string, init?: RequestInit) =>
    fetch("http://127.0.0.1:" + port + endpoint, { signal: AbortSignal.timeout(7000), ...init });
  try {
    fixture.run("--profile", "postgres", "up", "-d", "--no-build", "--wait", "--wait-timeout", "60");
    const shop = fixture.port("shop", 3000);
    const controller = fixture.port("pey", 3002);
    const checkout = await request(shop, "/checkout", { method: "POST" });
    expect(checkout.status).toBe(201);
    const checkoutBody = await checkout.text();
    const { chargeId } = JSON.parse(checkoutBody) as { chargeId: string };
    expect(chargeId).toMatch(/^[0-9a-f]{10}$/);
    const payment = await request(controller, "/pay/" + chargeId, {
      method: "POST",
      headers: { authorization: "Bearer " + fixture.control },
    });
    expect(payment.status).toBe(200);
    const paymentBody = await payment.text();
    expect(JSON.parse(paymentBody)).toEqual({ deliveries: [200, 200] });
    const orderBody = await (await request(shop, "/order")).text();
    expect(JSON.parse(orderBody)).toEqual({ confirmations: 1 });
    expect(
      docker([
        "run",
        "--rm",
        "--network",
        "none",
        "--entrypoint",
        "node",
        images.shop,
        "-e",
        "try { require.resolve('@pagaqr/check'); process.stdout.write('present'); } catch (e) { process.stdout.write(e.code); }",
      ]),
    ).toBe("MODULE_NOT_FOUND");
    const output = [
      checkoutBody,
      paymentBody,
      orderBody,
      fixture.run("logs", "--tail", "20", "shop", "pey"),
    ].join("\n");
    for (const canary of [apiKey, secret, fixture.password, fixture.control])
      expect(output).not.toContain(canary);
    const shopId = fixture.run("ps", "-q", "shop");
    fixture.run("stop", "--timeout", "10", "shop");
    expect(docker(["inspect", "--format", "{{.State.ExitCode}}", shopId])).toBe("0");
  } finally {
    fixture.stop();
  }
}, 150_000);
