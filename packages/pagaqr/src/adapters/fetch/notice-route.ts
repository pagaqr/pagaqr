import type { PagaqrInboundPort } from "../../ports/inbound.js";
import type { ClockPort, LoggerPort } from "../../ports/outbound.js";
import { systemClock } from "../clock/index.js";
import { readBoundedBody } from "../http/bounded-body.js";

const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const MAX_BODY_BYTES = 65_536;
const DEADLINE_MS = 14_000;
const MAX_IN_FLIGHT_NOTICES = 8;
const empty = (status: number) => new Response(null, { status, headers: PRIVATE });
const noticeOutcomes = new Map([
  [200, "accepted"],
  [401, "authentication_refused"],
  [405, "method_not_allowed"],
  [413, "too_large"],
  [415, "unsupported_media_type"],
  [503, "retry"],
]);

function finish(response: Response, logger?: LoggerPort): Response {
  const outcome = noticeOutcomes.get(response.status) ?? "unexpected_status";
  logger?.event("notice_http_result", { outcome });
  return response;
}

export interface NoticeContext {
  readonly receivedAt: Date;
  readonly signal: AbortSignal;
}

interface NoticeRouteOptions {
  readonly clock?: ClockPort;
  readonly deadline?: () => AbortSignal;
  readonly logger?: LoggerPort;
}

export async function withinNoticeDeadline(
  request: Request,
  run: (context: NoticeContext) => Promise<Response>,
  options: NoticeRouteOptions = {},
): Promise<Response> {
  const receivedAt = (options.clock ?? systemClock).now();
  const signal = AbortSignal.any([
    request.signal,
    (options.deadline ?? (() => AbortSignal.timeout(DEADLINE_MS)))(),
  ]);
  if (signal.aborted) return finish(empty(503), options.logger);
  let expire: (() => void) | undefined;
  const timeout = new Promise<Response>((resolve) => {
    expire = () => resolve(empty(503));
    signal.addEventListener("abort", expire, { once: true });
  });
  try {
    return finish(await Promise.race([run({ receivedAt, signal }), timeout]), options.logger);
  } finally {
    if (expire) signal.removeEventListener("abort", expire);
  }
}

export function createNoticeRoute(
  pagaqr: Pick<PagaqrInboundPort, "handlePaymentNotice">,
  options: NoticeRouteOptions = {},
) {
  let inFlight = 0;

  async function readAndHandle(request: Request, context: NoticeContext): Promise<Response> {
    const type = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (type !== "application/json") return empty(415);
    const body = await readBoundedBody(request.body, MAX_BODY_BYTES, context.signal);
    if (!body.ok) {
      if (body.reason === "too_large") {
        options.logger?.event("notice_too_large", {});
        return empty(413);
      }
      return empty(503);
    }
    if (context.signal.aborted) return empty(503);
    const headers = Object.fromEntries(request.headers);
    const answer = await pagaqr.handlePaymentNotice({
      rawBody: body.bytes,
      headers,
      receivedAt: context.receivedAt,
    });
    return empty(answer.status);
  }

  async function admit(request: Request, context: NoticeContext): Promise<Response> {
    if (context.signal.aborted) return empty(503);
    if (inFlight >= MAX_IN_FLIGHT_NOTICES) return empty(503);
    inFlight++;
    try {
      // An HTTP timeout does not end the payment work or release its slot.
      return await readAndHandle(request, context);
    } finally {
      inFlight--;
    }
  }

  return async function notice(request: Request, context?: NoticeContext): Promise<Response> {
    if (request.method !== "POST")
      return finish(
        new Response(null, { status: 405, headers: { ...PRIVATE, Allow: "POST" } }),
        options.logger,
      );
    return context
      ? admit(request, context)
      : withinNoticeDeadline(request, (value) => admit(request, value), options);
  };
}
