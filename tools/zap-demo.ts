import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { newSeed, selectPort, sentinels, storeEnvironment } from "../apps/demo/e2e/support/environment.js";
import { HOST, startProductionStore } from "../apps/demo/e2e/support/production.js";
import { startPeyMock } from "../packages/check/src/pey-mock/index.js";
import { isolatedDatabase } from "../test/setup/postgres.js";

const IMAGE =
  "ghcr.io/zaproxy/zaproxy:stable@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c";
const APP = fileURLToPath(new URL("../apps/demo/", import.meta.url));

function docker(...args: string[]): string {
  return execFileSync("docker", args, {
    windowsHide: true,
    encoding: "utf8",
    timeout: 180_000,
    stdio: "pipe",
  }).trim();
}

function sendThroughProxy(proxyPort: number, target: URL, method: "GET" | "POST"): Promise<number> {
  return new Promise((finish, fail) => {
    const outbound = request(
      {
        hostname: HOST,
        port: proxyPort,
        method,
        path: target.href,
        headers: { host: target.host, ...(method === "POST" ? { "content-type": "application/json" } : {}) },
        timeout: 10_000,
      },
      (response) => {
        response.resume();
        response.once("end", () => finish(response.statusCode ?? 0));
        response.once("error", fail);
      },
    );
    outbound.once("timeout", () => outbound.destroy(new Error("The synthetic proxy request timed out")));
    outbound.once("error", fail);
    outbound.end(method === "POST" ? "{}" : undefined);
  });
}

async function passiveBaseline(demoPort: number, destination: string) {
  const key = randomBytes(24).toString("hex");
  const name = "pagaqr-zap-" + randomBytes(6).toString("hex");
  const linux = process.platform === "linux";
  const nativePort = linux ? await selectPort() : 8080;
  const network = linux ? ["--network", "host"] : ["-p", "127.0.0.1::8080"];
  const target = new URL(`http://${linux ? HOST : "host.docker.internal"}:${demoPort}`);
  docker(
    "run",
    "--rm",
    "-d",
    "--name",
    name,
    ...network,
    IMAGE,
    "zap.sh",
    "-daemon",
    "-host",
    linux ? HOST : "0.0.0.0",
    "-port",
    String(nativePort),
    "-config",
    "autoupdate.checkOnStart=false",
    "-config",
    "api.addrs.addr.name=.*",
    "-config",
    "api.addrs.addr.regex=true",
    "-config",
    "api.key=" + key,
  );
  try {
    const mapped = linux
      ? nativePort
      : Number(/^127\.0\.0\.1:(\d+)$/.exec(docker("port", name, "8080/tcp"))?.[1]);
    if (!Number.isSafeInteger(mapped) || mapped < 1) throw new Error("ZAP did not bind a loopback proxy");
    const api = (path: string): unknown => {
      try {
        const response = docker(
          "exec",
          name,
          "curl",
          "--silent",
          "--show-error",
          "--fail",
          "--max-time",
          "5",
          "-H",
          "X-ZAP-API-Key: " + key,
          "http://127.0.0.1:" + nativePort + path,
        );
        return JSON.parse(response) as unknown;
      } catch {
        throw new Error("The local ZAP API request failed");
      }
    };
    let ready = false;
    const startBy = performance.now() + 60_000;
    while (!ready && performance.now() < startBy) {
      try {
        api("/JSON/core/view/version/");
        ready = true;
      } catch {
        await delay(500);
      }
    }
    if (!ready) throw new Error("The local ZAP proxy did not start");
    const home = await sendThroughProxy(mapped, new URL("/", target), "GET");
    const notice = await sendThroughProxy(mapped, new URL("/api/pagaqr/webhooks/pey", target), "POST");
    if (home !== 200 || notice !== 401)
      throw new Error(`Unexpected synthetic demo response: ${home}, ${notice}`);
    const finishBy = performance.now() + 30_000;
    let remaining: number;
    do {
      await delay(400);
      const queue = api("/JSON/pscan/view/recordsToScan/") as { recordsToScan?: string };
      remaining = Number(queue.recordsToScan);
    } while (remaining > 0 && performance.now() < finishBy);
    if (remaining !== 0) throw new Error("The passive ZAP queue did not finish");
    const filter = "?baseurl=" + encodeURIComponent(target.origin);
    const traffic = api("/JSON/core/view/numberOfMessages/" + filter) as { numberOfMessages?: string };
    const messages = Number(traffic.numberOfMessages);
    if (!Number.isSafeInteger(messages) || messages < 2) throw new Error("ZAP missed the synthetic traffic");
    const report = api("/JSON/core/view/alerts/" + filter);
    mkdirSync(destination, { recursive: true });
    writeFileSync(
      join(destination, "zap-alerts.json"),
      JSON.stringify({ home, notice, messages, report }, null, 2) + "\n",
    );
    console.info("Passive baseline complete: synthetic document 200, unsigned notice 401, queue 0");
  } finally {
    docker("stop", "--timeout", "8", name);
  }
}

function buildDemo(env: NodeJS.ProcessEnv): void {
  const launcher = process.env["npm_execpath"];
  if (!launcher) throw new Error("Run the passive baseline through pnpm");
  const options = { cwd: APP, env, windowsHide: true, stdio: "inherit" as const, timeout: 240_000 };
  const args = ["run", "build"];
  if (/\.[cm]?js$/i.test(launcher)) execFileSync(process.execPath, [launcher, ...args], options);
  else execFileSync(launcher, args, options);
}

async function main(destination: string | undefined) {
  if (!destination) throw new Error("Choose a directory for the baseline report");
  const database = await isolatedDatabase();
  try {
    const seed = newSeed();
    const values = sentinels(seed);
    const port = await selectPort();
    const origin = `http://${HOST}:${port}`;
    const pey = await startPeyMock({ credentials: values });
    try {
      pey.prepareAccount(pey.bankAccountId, { clabe: values.clabe });
      const env = storeEnvironment(seed, database.url, origin, pey);
      buildDemo(env);
      const server = await startProductionStore(APP, env, port);
      try {
        await passiveBaseline(port, destination);
      } finally {
        await server.stop();
      }
    } finally {
      await pey.close();
    }
  } finally {
    await database.dispose();
  }
}

void main(process.argv[2]).catch((cause: unknown) => {
  console.error(cause instanceof Error ? cause.message : "The passive baseline failed");
  process.exitCode = 1;
});
