type ReadResult =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly ok: false; readonly reason: "too_large" | "interrupted" };

const interrupted = { ok: false, reason: "interrupted" } as const;

export async function readBoundedBody(
  body: ReadableStream<Uint8Array> | null,
  maximum: number,
  signal?: AbortSignal,
): Promise<ReadResult> {
  if (signal?.aborted) return interrupted;
  if (!body) return { ok: true, bytes: new Uint8Array() };
  if (body.locked) return interrupted;

  const reader = body.getReader();
  // A request cloned by middleware can keep the other branch of the tee open.
  const cancel = () => void reader.cancel().catch(() => undefined);
  signal?.addEventListener("abort", cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const item = await reader.read();
      if (signal?.aborted) return interrupted;
      if (item.done) break;
      if (!(item.value instanceof Uint8Array)) return interrupted;
      size += item.value.byteLength;
      if (size > maximum) {
        cancel();
        return { ok: false, reason: "too_large" };
      }
      if (item.value.byteLength > 0) chunks.push(item.value.slice());
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, bytes };
  } catch {
    return interrupted;
  } finally {
    signal?.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

type JsonResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly reason: "too_large" | "interrupted" | "invalid_json" };

/** Reads JSON only after enforcing the byte limit, independently of the Content-Length header. */
export async function readJsonBody(
  request: Request,
  maximum: number,
  deadline?: AbortSignal,
): Promise<JsonResult> {
  const signal = deadline ? AbortSignal.any([request.signal, deadline]) : request.signal;
  const result = await readBoundedBody(request.body, maximum, signal);
  if (!result.ok) return result;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(result.bytes);
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
}
