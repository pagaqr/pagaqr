import { execFileSync } from "node:child_process";
import { existsSync, mkdtempDisposableSync, mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startPeyMock } from "../../check/src/pey-mock/index.js";
import {
  newSeed,
  selectPort,
  sentinels,
  storeEnvironment,
} from "../../../apps/demo/e2e/support/environment.js";
import { HOST, startProductionStore } from "../../../apps/demo/e2e/support/production.js";
import { isolatedDatabase } from "../../../test/setup/postgres.js";
import { install, PACKAGE, requestMcp, writeJson } from "./support.js";

const ROOT = join(PACKAGE, "..", "..");

export const FIXTURE_PRIVACY_NOTICE = {
  controller: "Comercio ficticio de la prueba",
  address: "Domicilio sintético de la tienda",
  contact: "privacidad@example.test",
  version: "aviso-fixture-v1",
  text: "Este aviso de prueba describe la finalidad, la conservación y los derechos del comprador.",
} as const;
export const FIXTURE_DELIVERY = "Entrega sintética en persona el mismo día.";
const APPLY = {
  method: "tools/call",
  params: { name: "apply_installation_template", arguments: { profile: "next-postgres" } },
};

function pnpm(cwd: string, args: string[], env?: NodeJS.ProcessEnv): string {
  const executable = process.env["npm_execpath"];
  if (!executable) throw new Error("Run the template test through pnpm");
  const nodeScript = /\.[cm]?js$/i.test(executable);
  return execFileSync(nodeScript ? process.execPath : executable, nodeScript ? [executable, ...args] : args, {
    cwd,
    encoding: "utf8",
    env,
    stdio: "pipe",
    timeout: 90_000,
  });
}

function installStore(root: string, store: string): void {
  for (const name of ["pagaqr", "postgres", "checkout-react", "check"]) {
    pnpm(join(ROOT, "packages", name), ["pack", "--pack-destination", root]);
  }
  const archives = readdirSync(root).filter((name) => name.endsWith(".tgz"));
  if (archives.length !== 4) throw new Error("Expected four storefront tarballs");
  pnpm(store, [
    "--ignore-workspace",
    "add",
    "--prefer-offline",
    "--ignore-scripts",
    "--save-exact",
    ...archives.map((archive) => "../" + archive),
  ]);
}

interface GeneratedStore {
  readonly origin: string;
  readonly pey: Awaited<ReturnType<typeof startPeyMock>>;
  readonly seed: string;
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
}

export async function withGeneratedStore(run: (store: GeneratedStore) => Promise<void>): Promise<void> {
  using scratch = mkdtempDisposableSync(join(tmpdir(), "pagaqr-generated-store-"));
  const installed = install(scratch.path);
  const project = join(scratch.path, "store");
  mkdirSync(project);
  writeJson(join(project, "package.json"), { name: "store" });
  const { results } = await requestMcp(join(installed, "dist", "cli.js"), project, [APPLY], {
    installer: true,
    templateWrite: true,
    installedRoot: scratch.path,
  });
  const store = join(project, "pagaqr-installation");
  const result = results[0] as { structuredContent?: { status?: string } };
  if (result.structuredContent?.status !== "prepared") throw new Error("MCP did not prepare the template");
  if (!existsSync(join(store, "src", "app", "layout.tsx")))
    throw new Error("The MCP tarball did not generate an application");
  installStore(project, store);
  const next = createRequire(join(store, "package.json")).resolve("next/dist/bin/next");
  const built = pnpm(store, ["run", "build"], { ...process.env, NEXT_TELEMETRY_DISABLED: "1" });
  if (!built.includes("/api/pagaqr/webhooks/pey")) throw new Error("Generated build lost the webhook route");

  const database = await isolatedDatabase();
  try {
    const seed = newSeed();
    const values = sentinels(seed);
    const port = await selectPort();
    const origin = `http://${HOST}:${port}`;
    const pey = await startPeyMock({
      credentials: values,
      webhookUrl: origin + "/api/pagaqr/webhooks/pey",
      allowWebhookReceiver: (url) => url.origin === origin,
    });
    try {
      pey.prepareAccount(pey.bankAccountId, { clabe: values.clabe });
      const env: NodeJS.ProcessEnv = {
        ...storeEnvironment(seed, database.url, origin, pey),
        PAGAQR_DELIVERY_TERMS: FIXTURE_DELIVERY,
        PAGAQR_PRIVACY_CONTROLLER: FIXTURE_PRIVACY_NOTICE.controller,
        PAGAQR_PRIVACY_ADDRESS: FIXTURE_PRIVACY_NOTICE.address,
        PAGAQR_PRIVACY_CONTACT: FIXTURE_PRIVACY_NOTICE.contact,
        PAGAQR_PRIVACY_NOTICE_VERSION: FIXTURE_PRIVACY_NOTICE.version,
        PAGAQR_PRIVACY_NOTICE_TEXT: FIXTURE_PRIVACY_NOTICE.text,
      };
      delete env["PEY_WEBHOOK_SECRETS"];
      env["PEY_WEBHOOK_SECRET"] = values.webhookSecret;
      const server = await startProductionStore(store, env, port, {
        file: process.execPath,
        args: [next, "start", "--hostname", HOST, "--port", String(port)],
      });
      let logs: Awaited<ReturnType<typeof server.stop>>;
      try {
        await run({ origin, pey, seed, cwd: store, env });
      } finally {
        logs = await server.stop();
      }
      if (Buffer.concat([logs.stdout, logs.stderr]).includes(values.apiKey)) {
        throw new Error("A synthetic key appeared in the server logs");
      }
    } finally {
      await pey.close();
    }
  } finally {
    await database.dispose();
  }
}
