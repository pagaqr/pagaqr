import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPeyGateway, PEY_PROFILE } from "../packages/pagaqr/src/adapters/pey/index.js";
import { parseCentavosLiteral } from "../packages/pagaqr/src/core/money.js";
import type { GatewayTransaction } from "../packages/pagaqr/src/ports/outbound.js";

function isCent(value: string | undefined): boolean {
  if (value === undefined) return false;
  const amount = parseCentavosLiteral(value);
  return amount.ok && amount.value === 1;
}

export function verifySupervisedPayment(id: string, payment: GatewayTransaction | undefined): void {
  if (
    payment?.transactionId !== id ||
    payment.status !== "PAID" ||
    payment.currency !== "MXN" ||
    payment.paymentMethod !== "CODI" ||
    !Object.values(PEY_PROFILE.payableTypeByChannel).includes(payment.payableType) ||
    !isCent(payment.base) ||
    !isCent(payment.amount)
  ) {
    throw new Error("The supervised CoDi payment does not match the one-cent contract");
  }
}

async function verify() {
  const key = process.env["PEY_API_KEY"];
  const id = process.env["PEY_TEST_TRANSACTION_ID"];
  if (!key || !id || !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id))
    throw new Error("Missing protected contract configuration");
  const gateway = createPeyGateway({
    baseUrl: "https://api.pey.mx",
    apiKey: key,
    bankAccountId: "",
    fetch: (input, init) => fetch(input, { ...init, redirect: "error" }),
  });
  verifySupervisedPayment(id, await gateway.getTransaction(id));
  console.info("Confirmed supervised CoDi payment matches the one-cent contract");
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  void verify().catch(() => {
    console.error("Protected pey contract did not produce a verified result");
    process.exitCode = 1;
  });
}
