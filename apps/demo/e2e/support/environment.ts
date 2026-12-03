import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { HOST } from "./production.js";

export const MERCHANT = "Origen Café S.A. de C.V. (navegador)";
const LABEL = "browser-sentinel";

export function fingerprint(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function sentinels(seed: string) {
  if (!/^[a-f0-9]{36}$/.test(seed)) throw new Error("Launch browser tests through the demo e2e script");
  const number = (purpose: string, width: number) =>
    (BigInt("0x" + fingerprint(seed + purpose)) % 10n ** BigInt(width)).toString().padStart(width, "0");
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const keyId =
    "0" +
    [...Buffer.from(fingerprint(seed + "key-id"), "hex")]
      .slice(0, 25)
      .map((byte) => alphabet[byte % 32])
      .join("");
  return {
    apiKey: `${LABEL}-api-${fingerprint(seed + "api")}`,
    apiKeyId: keyId,
    webhookSecret: "whsec_" + Buffer.from(fingerprint(seed + "webhook"), "hex").toString("base64"),
    clabe: number("clabe", 18),
    phoneKey: `${LABEL}-phone-key-${fingerprint(seed + "phone-key")}`,
    cron: `${LABEL}-cron-${fingerprint(seed + "cron")}`,
    phone: "55" + number("phone", 8),
  };
}

export type Sentinels = ReturnType<typeof sentinels>;

export function newSeed() {
  return randomBytes(18).toString("hex");
}

export function storeEnvironment(
  seed: string,
  databaseUrl: string,
  storeOrigin: string,
  pey: { baseUrl: string; bankAccountId: string },
): NodeJS.ProcessEnv {
  const values = sentinels(seed);
  return {
    ...process.env,
    PAGAQR_E2E_RUN: seed,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    DATABASE_URL: databaseUrl,
    PAGAQR_ENVIRONMENT: "test",
    PAGAQR_STORE_ORIGIN: storeOrigin,
    PAGAQR_MERCHANT_NAME: MERCHANT,
    PEY_BASE_URL: pey.baseUrl,
    PEY_API_KEY: values.apiKey,
    PEY_API_KEY_ID: values.apiKeyId,
    PEY_BANK_ACCOUNT_ID: pey.bankAccountId,
    PEY_APPROVED_CLABE: values.clabe,
    PEY_WEBHOOK_SECRETS: values.webhookSecret,
    PAGAQR_PHONE_KEY_SECRET: values.phoneKey,
    CRON_SECRET: values.cron,
  };
}

export async function selectPort(): Promise<number> {
  const listener = createServer();
  await once(listener.listen(0, HOST), "listening");
  const address = listener.address();
  await new Promise<void>((done, fail) => listener.close((error) => (error ? fail(error) : done())));
  if (!address || typeof address === "string") throw new Error("Could not select a loopback port");
  return address.port;
}
