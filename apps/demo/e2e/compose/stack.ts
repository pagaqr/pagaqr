import { execFileSync } from "node:child_process";

/** What the runner hands the browser tests about the Compose stack it started. */
export function composeStack() {
  const env = process.env;
  const url = env["PAGAQR_COMPOSE_URL"];
  const control = env["PAGAQR_COMPOSE_CONTROL"];
  const token = env["PAGAQR_STACK_CONTROL_TOKEN"];
  const project = env["PAGAQR_STACK_PROJECT"];
  if (!url || !control || !token || !project)
    throw new Error("Launch the Compose browser tests through e2e:compose");
  return { url, control, token, project };
}

export type ComposeStack = ReturnType<typeof composeStack>;

const ORDER_ID = /^[A-Za-z0-9_-]{22}$/;

/** Runs one read-only query as the database owner, inside the database container. */
export function sql(stack: ComposeStack, query: string, orderId: string): string {
  if (!ORDER_ID.test(orderId)) throw new Error("Unexpected order id");
  return execFileSync(
    "docker",
    [
      "compose",
      "-p",
      stack.project,
      "exec",
      "-T",
      "demo-db",
      "psql",
      "-U",
      "pagaqr_owner",
      "-d",
      "pagaqr_demo",
      "-Atqc",
      query.replaceAll("$1", `'${orderId}'`),
    ],
    { encoding: "utf8", windowsHide: true, timeout: 30_000 },
  ).trim();
}

/** Calls a test control of the pey simulator; only the runner and these tests hold its token. */
export async function control<T>(stack: ComposeStack, method: "GET" | "POST", path: string): Promise<T> {
  const response = await fetch(stack.control + path, {
    method,
    headers: { authorization: "Bearer " + stack.token },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Simulator control ${path} answered ${String(response.status)}`);
  return (await response.json()) as T;
}
