import { errorReply } from "./model.js";

export type PeyMockFault =
  | { kind: "hold-after-create" }
  | { kind: "respond"; status: number; body?: unknown; retryAfter?: string }
  | { kind: "raw-response"; status: number; body: string };

export function faultQueues() {
  const queues = new Map<string, PeyMockFault[]>();
  return {
    script(method: "GET" | "POST", path: string, faults: readonly PeyMockFault[]): void {
      if (
        (method !== "GET" && method !== "POST") ||
        !/^\/[a-zA-Z0-9/_-]+$/.test(path) ||
        faults.length > 100
      ) {
        throw new Error("Invalid fault target or sequence length");
      }
      for (const fault of faults) {
        if (fault.kind === "hold-after-create") {
          if (method !== "POST" || (path !== "/codi/qr" && path !== "/codi/pn")) {
            throw new Error("Only a create operation can hold its response after creation");
          }
        } else if (!Number.isInteger(fault.status) || fault.status < 200 || fault.status > 599) {
          throw new Error("Invalid scripted HTTP status");
        }
      }
      queues.set(
        `${method} ${path}`,
        faults.map((fault) => ({ ...fault })),
      );
    },
    take(method: string, path: string): PeyMockFault | undefined {
      const key = `${method} ${path}`;
      const queue = queues.get(key);
      const fault = queue?.shift();
      if (queue?.length === 0) queues.delete(key);
      return fault;
    },
  };
}

export function scriptedBody(fault: Extract<PeyMockFault, { kind: "respond" }>): unknown {
  if (fault.body !== undefined) return fault.body;
  if (fault.status < 400) return {};
  const types: Record<number, string> = {
    404: "NOT_FOUND",
    429: "CALL_LIMIT_REACHED",
    500: "INTERNAL_SERVER_ERROR",
    503: "SERVICE_UNAVAILABLE",
  };
  return errorReply(fault.status, types[fault.status] ?? "INVALID_REQUEST", "Scripted response").body;
}
