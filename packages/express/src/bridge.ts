import type { IncomingMessage, ServerResponse } from "node:http";

/** A Fetch route: pagaqr's own handlers, or any function of the same shape. */
export type FetchHandler<Req extends IncomingMessage = IncomingMessage> = (
  request: Request,
  req: Req,
) => Response | Promise<Response>;

export interface ExpressBridgeOptions {
  /** The store's canonical origin: the URL the Fetch route sees, whatever the Host header says. */
  readonly storeOrigin: string;
  /** Bytes read from the request at most; one byte more is handed over so the route refuses it. */
  readonly maxBodyBytes?: number;
  /** How long the body may take to arrive before the request is answered with 408. */
  readonly bodyTimeoutMs?: number;
}

/** pey's notice is verified up to 64 KiB; the same ceiling bounds every body the bridge reads. */
const DEFAULT_MAX_BODY_BYTES = 65_536;
const DEFAULT_BODY_TIMEOUT_MS = 10_000;
const PRIVATE = "private, no-store";
const HOP_BY_HOP = new Set(["connection", "keep-alive", "transfer-encoding", "upgrade", "host", "expect"]);

/**
 * An earlier middleware (usually `express.json()`) read the body before the bridge: the bytes pey
 * signed are gone, so the request is refused instead of rebuilt from a parsed copy.
 */
export class BodyAlreadyConsumedError extends Error {
  readonly code = "PAGAQR_BODY_CONSUMED";
  readonly status = 500;
  readonly expose = false;
  constructor() {
    super(
      "pagaqr: the request body was already read by an earlier middleware; " +
        "mount the pagaqr routes before express.json() and any other body parser",
    );
    this.name = "BodyAlreadyConsumedError";
  }
}

interface BodyState {
  truncated: boolean;
  timedOut: boolean;
  stop(): void;
}

/**
 * The request body as a Fetch stream of the bytes as they arrived. Reading stops one byte past the
 * limit, so the route takes the same decision it takes over an oversized Fetch body, and a body
 * that does not finish within the budget errors the stream.
 */
function bodyStream(
  req: IncomingMessage,
  limit: number,
  timeoutMs: number,
): [ReadableStream<Uint8Array>, BodyState] {
  let received = 0;
  let onData: (chunk: Buffer) => void = () => undefined;
  let onEnd: () => void = () => undefined;
  let onError: (cause: unknown) => void = () => undefined;
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  const state: BodyState = {
    truncated: false,
    timedOut: false,
    stop() {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      req.off("data", onData);
      req.off("end", onEnd);
      req.off("error", onError);
      req.pause();
    },
  };
  const stream = new ReadableStream<Uint8Array>(
    {
      start(controller) {
        timer = setTimeout(() => {
          state.timedOut = true;
          state.stop();
          controller.error(new DOMException("The request body did not arrive in time", "TimeoutError"));
        }, timeoutMs);
        onData = (chunk) => {
          const room = limit + 1 - received;
          if (chunk.byteLength >= room) {
            controller.enqueue(new Uint8Array(chunk.subarray(0, room)));
            received += room;
            state.truncated = true;
            state.stop();
            // The tail is discarded as it arrives, never handed to the route.
            req.resume();
            controller.close();
            return;
          }
          received += chunk.byteLength;
          controller.enqueue(new Uint8Array(chunk));
          if ((controller.desiredSize ?? 0) <= 0) req.pause();
        };
        onEnd = () => {
          state.stop();
          controller.close();
        };
        onError = (cause) => {
          state.stop();
          controller.error(cause);
        };
        req.on("data", onData);
        req.on("end", onEnd);
        req.on("error", onError);
      },
      pull() {
        req.resume();
      },
      cancel() {
        state.stop();
      },
    },
    { highWaterMark: 64 * 1024, size: (chunk) => chunk.byteLength },
  );
  return [stream, state];
}

function requestHeaders(req: IncomingMessage, authority: string): Headers {
  const headers = new Headers();
  const raw = req.rawHeaders;
  for (let index = 0; index + 1 < raw.length; index += 2) {
    const name = raw[index] ?? "";
    if (!HOP_BY_HOP.has(name.toLowerCase())) headers.append(name, raw[index + 1] ?? "");
  }
  headers.set("host", authority);
  return headers;
}

/** The URL of the store origin with the path and query of the request target, never its authority. */
function targetUrl(req: IncomingMessage & { originalUrl?: string }, origin: URL): URL {
  const target = new URL(req.originalUrl ?? req.url ?? "/", "http://request-target.invalid");
  const url = new URL(origin.href);
  url.pathname = target.pathname;
  url.search = target.search;
  return url;
}

async function writeResponse(response: Response, res: ServerResponse): Promise<void> {
  res.statusCode = response.status;
  for (const [name, value] of response.headers) if (name !== "set-cookie") res.setHeader(name, value);
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) res.setHeader("Set-Cookie", cookies);
  if (!response.body) {
    res.end();
    return;
  }
  const reader: ReadableStreamDefaultReader<unknown> = response.body.getReader();
  const abandon = () => void reader.cancel().catch(() => undefined);
  res.once("close", abandon);
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (res.destroyed) return;
      const bytes: unknown = chunk.value;
      if (!(bytes instanceof Uint8Array)) throw new TypeError("A Fetch response body must be bytes");
      // The bytes go out as they are: a PNG is never decoded to text on the way.
      if (!res.write(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))) {
        await new Promise<void>((resolve) => {
          res.once("drain", resolve);
          res.once("close", resolve);
        });
      }
    }
    res.end();
  } finally {
    res.off("close", abandon);
  }
}

function canonicalOrigin(storeOrigin: string): URL {
  const parsed = new URL(storeOrigin);
  if (parsed.origin !== storeOrigin || !["https:", "http:"].includes(parsed.protocol)) {
    throw new TypeError("storeOrigin must be a canonical HTTP or HTTPS origin");
  }
  return parsed;
}

/**
 * Mounts a Fetch route on Express. The route decides everything; the bridge only carries the
 * request in (raw body, headers, the store's own URL) and the response out (status, every header,
 * streamed bytes). Mount it before any body parser.
 */
export function createExpressHandler<Req extends IncomingMessage = IncomingMessage>(
  handler: FetchHandler<Req>,
  options: ExpressBridgeOptions,
) {
  const origin = canonicalOrigin(options.storeOrigin);
  const limit = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const timeoutMs = options.bodyTimeoutMs ?? DEFAULT_BODY_TIMEOUT_MS;
  if (!Number.isSafeInteger(limit) || limit < 0) throw new TypeError("maxBodyBytes must be a whole number");
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new TypeError("bodyTimeoutMs must be positive");

  return (req: Req, res: ServerResponse, next: (error?: unknown) => void): void => {
    const method = (req.method ?? "GET").toUpperCase();
    const hasBody = method !== "GET" && method !== "HEAD";
    const parsed = (req as { body?: unknown }).body !== undefined;
    if (hasBody && (parsed || req.readableDidRead || req.readableEnded)) {
      next(new BodyAlreadyConsumedError());
      return;
    }
    const [body, state] = hasBody ? bodyStream(req, limit, timeoutMs) : [undefined, undefined];
    const run = async () => {
      try {
        const request = new Request(targetUrl(req, origin), {
          method,
          headers: requestHeaders(req, origin.host),
          ...(body ? { body, duplex: "half" } : {}),
        });
        const response = await handler(request, req);
        // A route may catch the failed read and answer on its own; the late body is still a 408.
        if (state?.timedOut) {
          await response.body?.cancel();
          res.writeHead(408, { "Cache-Control": PRIVATE, Connection: "close" }).end();
          return;
        }
        if (state?.truncated) {
          // The route only saw the first bytes past the limit. Whatever it answered over a cut body,
          // the request is too large: no route acts on a truncated body as if it were whole.
          await response.body?.cancel();
          // The tail is drained, not read into memory; a sender that keeps writing past the budget
          // loses the connection. Closing at once would reset it before the answer is read.
          res.once("finish", () =>
            setTimeout(() => {
              if (!req.complete) req.socket.destroy();
            }, timeoutMs).unref(),
          );
          res.writeHead(413, { "Cache-Control": PRIVATE }).end();
          return;
        }
        await writeResponse(response, res);
      } catch (cause) {
        if (state?.timedOut && !res.headersSent) {
          res.writeHead(408, { "Cache-Control": PRIVATE, Connection: "close" }).end();
          return;
        }
        if (state?.truncated && !res.headersSent) {
          res.writeHead(413, { "Cache-Control": PRIVATE, Connection: "close" }).end();
          return;
        }
        if (res.headersSent) {
          res.destroy(cause instanceof Error ? cause : undefined);
          return;
        }
        next(cause);
      } finally {
        state?.stop();
      }
    };
    void run();
  };
}
