import { createServer } from "node:http";

interface BarrierClient {
  query(sql: string, values?: string[]): Promise<unknown>;
  release(destroy?: boolean): void;
}

export async function withAttemptBarrier<T>(
  barrier: BarrierClient,
  attemptId: string,
  run: () => Promise<T>,
) {
  try {
    await barrier.query("BEGIN");
    await barrier.query("SELECT 1 FROM pagaqr_attempts WHERE attempt_id = $1 FOR UPDATE", [attemptId]);
    return await run();
  } finally {
    let committed = false;
    try {
      await barrier.query("COMMIT");
      committed = true;
    } finally {
      barrier.release(!committed);
    }
  }
}

export function createFetchTestServer(route: (request: Request) => Promise<Response>) {
  return createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    async function reply() {
      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) {
        if (typeof value === "string") headers.set(name, value);
      }
      const method = request.method ?? "GET";
      const input = new Request(`http://127.0.0.1${request.url ?? "/"}`, {
        method,
        headers,
        ...(method === "POST" ? { body: Buffer.concat(chunks) } : {}),
      });
      const output = await route(input);
      const body = Buffer.from(await output.arrayBuffer());
      response.writeHead(output.status, Object.fromEntries(output.headers));
      response.end(body);
    }
    request.on("end", () => {
      void reply().catch(() => {
        if (response.headersSent) response.destroy();
        else response.writeHead(503).end();
      });
    });
  });
}
