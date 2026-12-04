import { crc32 } from "node:zlib";
import QRCode from "qrcode";
import { z } from "zod";
import type { PagaqrInboundPort, StartChargeResult } from "../../ports/inbound.js";
import type { ClockPort, OrderId } from "../../ports/outbound.js";
import { systemClock } from "../clock/index.js";
import { readJsonBody } from "../http/bounded-body.js";
import { assertSafeLogger, type SafeLogger } from "../logger/index.js";
import { createInstanceQrStore } from "./qr-store.js";
import type { FetchQrStore } from "./qr-store.js";
import { createInstancePhoneCounter } from "./session-phones.js";
import type { SessionPhoneCounter } from "./session-phones.js";

export type AuthorizeOrderAccess = (
  request: Request,
  orderId: OrderId,
) => false | { readonly sessionId: string } | Promise<false | { readonly sessionId: string }>;

export interface FetchRoutesOptions {
  readonly storeOrigin: string;
  readonly authorizeOrderAccess: AuthorizeOrderAccess;
  readonly logger: SafeLogger;
  readonly clock?: ClockPort;
  readonly qrStore?: FetchQrStore;
  readonly phoneSessions?: SessionPhoneCounter;
  /** Store policy for authorized push requests, before any phone observation or charge. */
  readonly authorizePhoneUse?: (input: {
    readonly headers: Headers;
    readonly orderId: OrderId;
    readonly orderVersion: number;
    readonly sessionId: string;
    readonly now: Date;
  }) => Promise<boolean>;
}

function respond(
  body: string | Uint8Array<ArrayBuffer>,
  status: number,
  init: Record<string, string>,
): Response {
  const headers = new Headers(init);
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(body, { status, headers });
}

function json(value: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return respond(JSON.stringify(value), status, { "Content-Type": "application/json", ...headers });
}

const notFound = () => json({ error: "order_not_found" }, 404);
const unavailable = () => json({ error: "unavailable" }, 503);
const invalid = () => json({ error: "invalid_request" }, 400);
const methodNotAllowed = (allowed: string) => json({ error: "method_not_allowed" }, 405, { Allow: allowed });

const MAX_CHARGE_BODY_BYTES = 4096;
const orderId = z
  .string()
  .min(1)
  .max(256)
  .refine((value) => value.trim().length > 0);
// The order version the buyer saw: a charge is only issued for that exact order.
const orderVersion = z.number().refine((value) => Number.isSafeInteger(value) && value >= 1);
const chargeBody = z.discriminatedUnion("channel", [
  z.strictObject({ orderId, orderVersion, channel: z.literal("qr") }),
  z.strictObject({ orderId, orderVersion, channel: z.literal("push"), phone: z.string().regex(/^\d{10}$/) }),
]);

async function readCharge(request: Request): Promise<z.infer<typeof chargeBody> | undefined> {
  const body = await readJsonBody(request, MAX_CHARGE_BODY_BYTES, AbortSignal.timeout(5_000));
  if (!body.ok) return undefined;
  const parsed = chargeBody.safeParse(body.value);
  return parsed.success ? parsed.data : undefined;
}

const { toBuffer } = QRCode;
const MAX_PROVIDER_IMAGE_BYTES = 256 * 1024;
const MAX_PROVIDER_IMAGE_CHARS = Math.ceil(MAX_PROVIDER_IMAGE_BYTES / 3) * 4;
const MAX_QR_PAYLOAD_CHARS = 4096;
const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
const PNG_END = Buffer.from("0000000049454e44ae426082", "hex");

function validPngChunks(png: Buffer): boolean {
  if (png.readUInt32BE(8) !== 13) return false;
  let offset = PNG_SIGNATURE.length;
  let hasImageData = false;
  for (;;) {
    if (offset + 12 > png.length) return false;
    const typeOffset = offset + 4;
    const checksum = offset + 8 + png.readUInt32BE(offset);
    if (
      checksum + 4 > png.length ||
      crc32(png.subarray(typeOffset, checksum)) !== png.readUInt32BE(checksum)
    ) {
      return false;
    }
    const type = png.toString("ascii", typeOffset, typeOffset + 4);
    offset = checksum + 4;
    if (type === "IDAT") hasImageData = true;
    if (type === "IEND") return hasImageData && offset === png.length;
  }
}

function decodeProviderImage(image: string | undefined): Uint8Array<ArrayBuffer> | undefined {
  if (!image || image.length > MAX_PROVIDER_IMAGE_CHARS) return undefined;
  const png = Buffer.from(image, "base64");
  if (
    png.length > MAX_PROVIDER_IMAGE_BYTES ||
    png.toString("base64") !== image ||
    !png.subarray(0, 8).equals(PNG_SIGNATURE) ||
    png.toString("ascii", 12, 16) !== "IHDR" ||
    !png.subarray(-12).equals(PNG_END)
  ) {
    return undefined;
  }
  if (!validPngChunks(png)) return undefined;
  return new Uint8Array(png);
}

const rejectionStatuses: Record<Extract<StartChargeResult, { kind: "rejected" }>["reason"], number> = {
  active_attempt: 409,
  push_limit: 429,
  store_limit: 429,
  charges_disabled: 503,
  order_already_paid: 409,
  order_not_found: 404,
  order_cancelled: 409,
  invalid_total: 422,
  gateway_rejected: 502,
  order_changed: 409,
};

export function createFetchRoutes(pagaqr: PagaqrInboundPort, options: FetchRoutesOptions) {
  const { storeOrigin, authorizeOrderAccess, logger, clock = systemClock } = options;
  if (typeof authorizeOrderAccess !== "function") throw new TypeError("authorizeOrderAccess is required");
  assertSafeLogger(logger);
  const parsedOrigin = new URL(storeOrigin);
  if (parsedOrigin.origin !== storeOrigin || !["https:", "http:"].includes(parsedOrigin.protocol)) {
    throw new TypeError("storeOrigin must be a canonical HTTP or HTTPS origin");
  }
  const images = options.qrStore ?? createInstanceQrStore(clock);
  const phones = options.phoneSessions ?? createInstancePhoneCounter();

  async function access(request: Request, orderId: OrderId) {
    const authorization = await authorizeOrderAccess(request, orderId);
    if (authorization && typeof authorization.sessionId === "string" && authorization.sessionId.trim())
      return authorization;
    logger.event("order_access_denied", {});
    return false;
  }

  async function charge(request: Request): Promise<Response> {
    if (request.method !== "POST") return methodNotAllowed("POST");
    const origin = request.headers.get("Origin");
    if (origin !== storeOrigin) return json({ error: "forbidden" }, 403);
    try {
      const input = await readCharge(request);
      if (!input) return invalid();
      const orderId = input.orderId as OrderId;
      const authorization = await access(request, orderId);
      if (!authorization) return notFound();
      if (input.channel === "push") {
        const now = clock.now();
        if (
          options.authorizePhoneUse &&
          !(await options.authorizePhoneUse({
            headers: request.headers,
            orderId,
            orderVersion: input.orderVersion,
            sessionId: authorization.sessionId,
            now,
          }))
        )
          return invalid();
        if (
          await phones.observe({
            sessionId: authorization.sessionId,
            phone: input.phone,
            observedAtMs: now.getTime(),
          })
        )
          logger.event("multiple_phones_in_session", {});
      }
      const result = await pagaqr.startCharge({
        orderId,
        expectedVersion: input.orderVersion,
        channel: input.channel,
        ...(input.channel === "push" ? { phone: input.phone } : {}),
      });
      if (result.kind === "rejected") return json({ error: result.reason }, rejectionStatuses[result.reason]);
      if (result.kind === "qr") {
        const current = await pagaqr.getOrderStatus(orderId, { chargeId: result.chargeId });
        if (current?.state !== "charge_issued") return json({ error: "order_cancelled" }, 409);
        if (result.qrPayload.length > MAX_QR_PAYLOAD_CHARS || result.chargeId.length > 256)
          return unavailable();
        const image = result.qrImage;
        await images.put(orderId, {
          chargeId: result.chargeId,
          payload: result.qrPayload,
          ...(image !== undefined && image.length <= MAX_PROVIDER_IMAGE_CHARS ? { image } : {}),
          expiresAtMs: result.expiresAt.getTime(),
        });
      }
      return json({ kind: result.kind, expiresAt: result.expiresAt }, result.kind === "qr" ? 201 : 202);
    } catch (cause) {
      logger.error(cause);
      return unavailable();
    }
  }

  async function status(request: Request, id: string): Promise<Response> {
    if (request.method !== "GET") return methodNotAllowed("GET");
    const parsed = orderId.safeParse(id);
    if (!parsed.success) return notFound();
    try {
      const order = parsed.data as OrderId;
      if (!(await access(request, order))) return notFound();
      const current = await pagaqr.getOrderStatus(order);
      if (current === undefined) return notFound();
      return json(
        current.channel === undefined
          ? { state: current.state }
          : { state: current.state, channel: current.channel },
      );
    } catch (cause) {
      logger.error(cause);
      return unavailable();
    }
  }

  async function qr(request: Request, id: string): Promise<Response> {
    if (request.method !== "GET") return methodNotAllowed("GET");
    const parsed = orderId.safeParse(id);
    if (!parsed.success) return notFound();
    try {
      const orderId = parsed.data as OrderId;
      if (!(await access(request, orderId))) return notFound();
      const material = await images.get(orderId);
      if (!material || material.expiresAtMs <= clock.now().getTime()) return notFound();
      const current = await pagaqr.getOrderStatus(orderId, { chargeId: material.chargeId });
      if (current?.state !== "charge_issued") return notFound();
      const supplied = decodeProviderImage(material.image);
      const bytes = supplied ?? new Uint8Array(await toBuffer(material.payload, { type: "png" }));
      if (material.expiresAtMs <= clock.now().getTime()) return notFound();
      return respond(bytes, 200, { "Content-Type": "image/png", "X-Content-Type-Options": "nosniff" });
    } catch (cause) {
      logger.error(cause);
      return unavailable();
    }
  }

  return { charge, status, qr };
}
