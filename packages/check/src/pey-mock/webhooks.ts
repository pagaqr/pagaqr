import { Webhook } from "standardwebhooks";
import { wireAmount } from "./model.js";
import type { createState } from "./model.js";

export interface MockWebhookEnvelope {
  body: string;
  headers: {
    "content-type": "application/json";
    "webhook-id": string;
    "webhook-timestamp": string;
    "webhook-signature": string;
  };
}

export function prepareWebhook(state: ReturnType<typeof createState>, txId: string): MockWebhookEnvelope {
  const tx = state.transactions.get(txId);
  if (!tx || tx.paidAt === undefined) throw new Error("A paid synthetic transaction is required");
  const id = `msg_mock_${txId}`;
  const timestamp = new Date(state.clock());
  const body = JSON.stringify({
    type: `codi.${tx.charge.channel}.payment_received`,
    transactionId: txId,
    ...(tx.charge.channel === "qr" ? { codiQrId: tx.charge.id } : {}),
    apiKeyId: state.apiKeyId,
    bankAccountId: tx.charge.bankAccountId,
    amount: wireAmount(tx.cents),
    concept: tx.charge.concept,
    numRef: tx.charge.numRef,
    datePaid: Math.floor(tx.paidAt / 1000),
    metadata: { externalMetadata: tx.charge.metadata },
  });
  return {
    body,
    headers: {
      "content-type": "application/json",
      "webhook-id": id,
      "webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
      "webhook-signature": new Webhook(state.webhookSecret).sign(id, timestamp, Buffer.from(body)),
    },
  };
}
