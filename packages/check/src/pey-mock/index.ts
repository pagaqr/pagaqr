import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { AccountInput, MockCredentials, PaymentReceipt } from "./model.js";
import { createState, errorReply, reply } from "./model.js";
import { journal } from "./journal.js";
import { faultQueues, scriptedBody } from "./faults.js";
import type { PeyMockFault } from "./faults.js";
import type { MockWebhookEnvelope } from "./webhooks.js";

export type { PeyMockFault, MockWebhookEnvelope };

export const PEY_MOCK_CONTRACT_VERSION = "0.1.0";

export interface PeyMockOptions {
  clock?: () => number;
  webhookUrl?: string;
  allowWebhookReceiver?: (receiver: URL) => boolean;
  host?: "127.0.0.1" | "0.0.0.0";
  port?: number;
  credentials?: MockCredentials;
  fingerprintPushPhone?: boolean;
}

export interface ObservedRequest {
  method: string;
  path: string;
  amountLiteral?: string;
}

export interface ObservedCreation {
  path: string;
  id: string;
  phoneFingerprint?: string;
}

export interface PeyMock {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly apiKeyId: string;
  readonly bankAccountId: string;
  readonly webhookSecret: string;
  close(): Promise<void>;
  prepareAccount(id: string, account?: AccountInput): void;
  pay(chargeId: string, amountCents?: bigint): PaymentReceipt;
  requests(): readonly ObservedRequest[];
  waitForRequest(method: string, path: string, after?: number): Promise<ObservedRequest>;
  script(method: "GET" | "POST", path: string, faults: readonly PeyMockFault[]): void;
  creations(): readonly ObservedCreation[];
  waitForCreation(path: "/codi/qr" | "/codi/pn", after?: number): Promise<ObservedCreation>;
  prepareWebhook(transactionId: string): Promise<MockWebhookEnvelope>;
  deliverWebhook(transactionId: string, timeoutMs?: number): Promise<{ status: number; ok: boolean }>;
}

export function configuredReceiver(options: PeyMockOptions): URL | undefined {
  if (!options.webhookUrl) return undefined;
  const url = new URL(options.webhookUrl);
  const loopback = ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash ||
    (options.allowWebhookReceiver ? !options.allowWebhookReceiver(url) : !loopback)
  ) {
    throw new Error("Unapproved webhook receiver");
  }
  return url;
}

async function readRequest(req: IncomingMessage): Promise<string> {
  req.setEncoding("utf8");
  let text = "";
  for await (const chunk of req) {
    text += String(chunk);
    if (Buffer.byteLength(text) > 65_536) throw new Error("Request is too large");
  }
  return text;
}

function send(res: ServerResponse, status: number, body: unknown, retryAfter?: string): void {
  res.writeHead(status, {
    "content-type": "application/json",
    ...(retryAfter === undefined ? {} : { "retry-after": retryAfter }),
  });
  res.end(JSON.stringify(body));
}

export async function startPeyMock(options: PeyMockOptions = {}): Promise<PeyMock> {
  const receiver = configuredReceiver(options);
  const state = createState(options.clock ?? Date.now, options.credentials);
  const history = journal<ObservedRequest>();
  const creations = journal<ObservedCreation>();
  const faults = faultQueues();
  const deliveries = new AbortController();
  let closed: Promise<void> | undefined;

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const method = req.method ?? "GET";
    if (req.headers.authorization !== `Bearer ${state.apiKey}`) {
      const result = errorReply(404, "NOT_FOUND", "Resource not found");
      send(res, result.status, result.body);
      return;
    }
    const rawBody = method === "POST" ? await readRequest(req) : "";
    const fault = faults.take(method, url.pathname);
    if (fault?.kind === "respond" || fault?.kind === "raw-response") {
      history.append({ method, path: url.pathname });
      if (fault.kind === "respond") send(res, fault.status, scriptedBody(fault), fault.retryAfter);
      else {
        res.writeHead(fault.status, { "content-type": "application/json" });
        res.end(fault.body);
      }
      return;
    }
    const result = reply(state, method, url, rawBody);
    const item: ObservedRequest = { method, path: url.pathname };
    if (result.amountLiteral !== undefined) item.amountLiteral = result.amountLiteral;
    if (result.createdId !== undefined)
      creations.append({
        path: item.path,
        id: result.createdId,
        ...(!options.fingerprintPushPhone || result.phoneFingerprint === undefined
          ? {}
          : { phoneFingerprint: result.phoneFingerprint }),
      });
    history.append(item);
    if (fault?.kind === "hold-after-create" && result.createdId !== undefined) return;
    send(res, result.status, result.body);
  }

  const server = createServer((req, res) => {
    void handle(req, res).catch(() => {
      if (!res.headersSent && !res.destroyed) {
        const result = errorReply(400, "INVALID_REQUEST", "Invalid request");
        send(res, result.status, result.body);
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 0, options.host ?? "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const { port } = server.address() as AddressInfo;

  async function prepareWebhook(transactionId: string): Promise<MockWebhookEnvelope> {
    if (closed) throw new Error("Mock is closed");
    const webhooks = await import("./webhooks.js");
    return webhooks.prepareWebhook(state, transactionId);
  }

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    apiKey: state.apiKey,
    apiKeyId: state.apiKeyId,
    bankAccountId: state.bankAccountId,
    webhookSecret: state.webhookSecret,
    prepareAccount: state.prepareAccount,
    pay: state.pay,
    requests: history.all,
    waitForRequest: (method, path, after = 0) =>
      history.wait((item) => item.method === method && item.path === path, after),
    script: (method, path, sequence) => faults.script(method, path, sequence),
    creations: creations.all,
    waitForCreation: (path, after = 0) => creations.wait((item) => item.path === path, after),
    prepareWebhook,
    deliverWebhook: async (transactionId, timeoutMs = 1_000) => {
      if (!receiver) throw new Error("Webhook receiver is not configured");
      const { headers, body } = await prepareWebhook(transactionId);
      const result = await fetch(receiver, {
        method: "POST",
        headers,
        body,
        redirect: "error",
        signal: AbortSignal.any([deliveries.signal, AbortSignal.timeout(timeoutMs)]),
      });
      await result.body?.cancel();
      return { status: result.status, ok: result.ok };
    },
    close: () => {
      closed ??= new Promise((resolve, reject) => {
        history.close();
        creations.close();
        deliveries.abort();
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeAllConnections();
      });
      return closed;
    },
  };
}
