import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, describe, expect, test, vi } from "vitest";

const demoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function pnpm(args: string[]): [string, string[]] {
  // The pnpm running the tests: on Windows a bare "pnpm" is a .cmd shim that spawnSync cannot start.
  const launcher = process.env["npm_execpath"];
  if (!launcher) throw new Error("Run the demo tests through pnpm");
  return /\.[cm]?js$/i.test(launcher) ? [process.execPath, [launcher, ...args]] : [launcher, args];
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });

describe("payment preview", () => {
  let server: ChildProcess | undefined;
  afterAll(() => {
    server?.kill();
  });

  test("shows the checkout with a selector of every state and error during development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const { default: PreviewPage } = await import("../../src/app/vista-de-pago/page");
    const html = renderToStaticMarkup(createElement(PreviewPage));
    vi.unstubAllEnvs();
    expect(html).toContain('class="pagaqr-checkout"');
    expect(html).toContain("<select");
    for (const scenario of [
      "Elegir canal",
      "QR esperando",
      "Pagado",
      "Vencido",
      "Pedido cambió",
      "Red caída",
    ]) {
      expect(html).toContain(scenario);
    }
  });

  test("hides the payment preview in production", { timeout: 300_000 }, async () => {
    const [command, args] = pnpm(["run", "build"]);
    const build = spawnSync(command, args, {
      cwd: demoRoot,
      encoding: "utf8",
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
      windowsHide: true,
    });
    expect(build.status, `${build.stdout}\n${build.stderr}`).toBe(0);
    const port = await freePort();
    const [start, startArgs] = pnpm(["exec", "next", "start", "-p", String(port), "-H", "127.0.0.1"]);
    server = spawn(start, startArgs, {
      cwd: demoRoot,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", NODE_ENV: "production" },
      stdio: "ignore",
      windowsHide: true,
    });
    let response: Response | undefined;
    for (let attempt = 0; attempt < 120 && !response; attempt++) {
      response = await fetch(`http://127.0.0.1:${port}/vista-de-pago`).catch(async () => {
        await new Promise((resolve) => setTimeout(resolve, 500));
        return undefined;
      });
    }
    expect(response?.status).toBe(404);
    expect(await response?.text()).not.toContain("pagaqr-checkout");
    const qr = await fetch(`http://127.0.0.1:${port}/vista-de-pago/api/orders/AbCdEfGhIjKlMnOpQrStUv/qr?r=1`);
    expect(qr.status).toBe(404);
    expect(qr.headers.get("content-type") ?? "").not.toContain("image/png");
  });

  test("keeps the preview double out of the published checkout", async () => {
    const { readFile } = await import("node:fs/promises");
    const manifest = JSON.parse(
      await readFile(join(demoRoot, "../../packages/checkout-react/package.json"), "utf8"),
    ) as { files: string[] };
    expect(manifest.files.some((entry) => entry.includes("test"))).toBe(false);
  });
});
