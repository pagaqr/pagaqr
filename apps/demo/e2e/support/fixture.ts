import { resolve } from "node:path";
import { startPeyMock } from "@pagaqr/check/pey-mock";
import type { PeyMock } from "@pagaqr/check/pey-mock";
import { test as base } from "@playwright/test";
import { isolatedDatabase } from "../../../../test/setup/postgres.js";
import type { IsolatedDatabase } from "../../../../test/setup/postgres.js";
import { selectPort, sentinels, storeEnvironment } from "./environment.js";
import type { Sentinels } from "./environment.js";
import { HOST, startProductionStore } from "./production.js";

export const DEMO_ROOT = resolve(import.meta.dirname, "..", "..");

export interface Store {
  readonly url: string;
  readonly pey: PeyMock;
  readonly pool: IsolatedDatabase["pool"];
  readonly values: Sentinels;
  readonly stop: Awaited<ReturnType<typeof startProductionStore>>["stop"];
}

export const test = base.extend<{ shop: Store }>({
  shop: async ({ browserName }, use) => {
    if (browserName !== "chromium") throw new Error("The demo payment tests use Chromium only");
    const seed = process.env["PAGAQR_E2E_RUN"] ?? "";
    const values = sentinels(seed);
    const database = await isolatedDatabase();
    try {
      const port = await selectPort();
      const url = `http://${HOST}:${port}`;
      const pey = await startPeyMock({
        credentials: values,
        fingerprintPushPhone: true,
        webhookUrl: `${url}/api/pagaqr/webhooks/pey`,
        allowWebhookReceiver: (receiver) => receiver.origin === url,
      });
      try {
        pey.prepareAccount(pey.bankAccountId, { clabe: values.clabe });
        const store = await startProductionStore(
          DEMO_ROOT,
          storeEnvironment(seed, database.url, url, pey),
          port,
        );
        try {
          await use({ ...store, pey, pool: database.pool, values });
        } finally {
          await store.stop();
        }
      } finally {
        await pey.close();
      }
    } finally {
      await database.dispose();
    }
  },
  baseURL: async ({ shop }, use) => {
    await use(shop.url);
  },
});
