import { afterEach, expect } from "vitest";
import { contractExamples, type ExampleName, PNG_BYTES } from "./contract-examples.js";

/** Requests that got an example meant for another route; checked after every test. */
const mismatches: string[] = [];

afterEach(() => {
  expect(mismatches.splice(0)).toEqual([]);
});

/** Records a mismatch when a contract example answers a request of another method or path. */
function checkRoute(reply: Reply, method: string, url: string): void {
  if (!(reply in contractExamples)) return;
  const { request } = contractExamples[reply as ExampleName];
  const pattern = request.path
    .split("{orderId}")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("[^/?]+");
  const path = url.split("?")[0] ?? url;
  if (request.method !== method || !new RegExp(`${pattern}$`).test(path)) {
    mismatches.push(`${reply} answered ${method} ${url}`);
  }
}

/** Failures the routes never emit but the browser can still see. */
export type ConsumerOnly = "network-down" | "invalid-json" | "unknown-code";
export type Reply = ExampleName | ConsumerOnly;

export interface RecordedRequest {
  readonly method: string;
  readonly url: string;
  readonly init: RequestInit;
  /** The parsed JSON body, when there is one. */
  readonly body: unknown;
}

export interface HeldReply {
  resolve(reply: Reply): void;
}

type Pending =
  { readonly reply: Reply } | { readonly held: Promise<Reply> } | { readonly raw: () => Response };

function toResponse(reply: Reply): Response {
  if (reply === "network-down") throw new TypeError("Failed to fetch");
  if (reply === "invalid-json") {
    return new Response("{not json", { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (reply === "unknown-code") {
    return Response.json({ error: "something_new" }, { status: 418 });
  }
  const { response } = contractExamples[reply];
  const body = response.body === "png" ? PNG_BYTES : JSON.stringify(response.body);
  return new Response(body, { status: response.status, headers: response.headers });
}

/**
 * A fake `fetch` built from the shared contract examples. Each test queues the replies in the
 * order it wants them, or holds one to settle it later, and reads back every request it got.
 */
export function createContractDouble() {
  const queue: Pending[] = [];
  const requests: RecordedRequest[] = [];

  const fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const raw = init.body;
    requests.push({
      method: init.method ?? "GET",
      url,
      init,
      body: typeof raw === "string" ? (JSON.parse(raw) as unknown) : undefined,
    });
    const next = queue.shift();
    if (!next) throw new Error(`unexpected request ${init.method ?? "GET"} ${url}`);
    const signal = init.signal;
    const aborted = new Promise<never>((_, reject) => {
      const abort = () => reject(new DOMException("aborted", "AbortError"));
      if (signal?.aborted) abort();
      signal?.addEventListener("abort", abort, { once: true });
    });
    aborted.catch(() => undefined);
    if ("raw" in next) return next.raw();
    const reply = "reply" in next ? next.reply : await Promise.race([next.held, aborted]);
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    checkRoute(reply, init.method ?? "GET", url);
    return toResponse(reply);
  };

  return {
    fetch: fetch satisfies typeof globalThis.fetch,
    requests,
    respondWith(...replies: Reply[]) {
      for (const reply of replies) queue.push({ reply });
    },
    /** A response the routes never send, built by the test (an echoed body, say). */
    respondWithRaw(build: () => Response) {
      queue.push({ raw: build });
    },
    hold(): HeldReply {
      let settle!: (reply: Reply) => void;
      queue.push({ held: new Promise<Reply>((resolve) => (settle = resolve)) });
      return { resolve: (reply) => settle(reply) };
    },
    get pending() {
      return queue.length;
    },
  };
}

export type ContractDouble = ReturnType<typeof createContractDouble>;
