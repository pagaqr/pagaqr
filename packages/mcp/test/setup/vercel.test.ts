import { describe, expect, test } from "vitest";
import type { EnvValue, SetupContext, StepStatus } from "../../src/setup/step.js";
import { createVercelStep, vercelStep } from "../../src/setup/steps/vercel.js";

const VERCEL_CANARY = "canary-vercel-0001";
const PROJECT = { id: "prj_tienda", name: "mi-tienda" };
const STORE_CANARY = "canary-pey-0002";

interface Call {
  readonly method: string;
  readonly url: string;
  readonly body?: string;
  readonly authorization?: string;
}

type Route = (call: Call) => { status: number; body: unknown } | undefined;

function harness(
  route: Route,
  answers: (question: string, options?: readonly string[]) => string = () => "",
) {
  const calls: Call[] = [];
  const memory = new Map<string, string>();
  const provided = new Map<string, EnvValue>([
    ["PEY_API_KEY", { value: STORE_CANARY, sensitive: true }],
    ["PEY_BANK_ACCOUNT_ID", { value: "01M94500V7SMKHDX69QEMP2ERF", sensitive: false }],
  ]);
  const fakeFetch = ((input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const call: Call = {
      method: init?.method ?? "GET",
      url: input instanceof Request ? input.url : input.toString(),
      ...(typeof init?.body === "string" ? { body: init.body } : {}),
      ...(headers.get("authorization") ? { authorization: headers.get("authorization") ?? "" } : {}),
    };
    calls.push(call);
    const answer = route(call) ?? { status: 404, body: { error: { code: "not_found" } } };
    return Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status }));
  }) as typeof globalThis.fetch;
  const context: SetupContext = {
    projectDir: "/tienda",
    environment: "test",
    fetch: fakeFetch,
    signal: new AbortController().signal,
    secret: (name) => Promise.resolve(name === "VERCEL_TOKEN" ? VERCEL_CANARY : "unused"),
    provide: (name, value) => void provided.set(name, value),
    provided: () => provided,
    remember: (key, value) => void memory.set(key, value),
    recall: (key) => memory.get(key),
    ask: (question, options) => Promise.resolve(answers(question, options)),
  };
  return { context, calls, memory, provided };
}

/** A Vercel account with one project, its production domain and whatever variables were upserted. */
function vercel() {
  const host = "mi-tienda.vercel.app";
  const domain = { name: host, projectId: PROJECT.id, verified: true };
  const envs = new Map<string, { key: string; type: string; target: string[]; value?: string }>();
  let deployments = [{ uid: "dpl_original" }];
  let created = 0;
  const route: Route = (call) => {
    const url = new URL(call.url);
    if (call.method === "GET" && url.pathname === "/v2/teams") return { status: 200, body: { teams: [] } };
    if (call.method === "GET" && url.pathname === "/v10/projects")
      return { status: 200, body: { projects: [PROJECT] } };
    if (call.method === "GET" && url.pathname === `/v9/projects/${PROJECT.id}`)
      return { status: 200, body: PROJECT };
    if (call.method === "GET" && url.pathname === `/v9/projects/${PROJECT.id}/domains`) {
      return {
        status: 200,
        body: {
          domains: [{ ...domain, name: "www.mi-tienda.mx", redirect: "mi-tienda.mx" }, domain],
        },
      };
    }
    if (call.method === "GET" && url.pathname === `/v9/projects/${PROJECT.id}/domains/${host}`)
      return { status: 200, body: domain };
    if (url.pathname === `/v10/projects/${PROJECT.id}/env`) {
      if (call.method === "GET") return { status: 200, body: { envs: [...envs.values()] } };
      for (const variable of JSON.parse(call.body ?? "[]") as {
        key: string;
        type: string;
        value: string;
      }[]) {
        envs.set(variable.key, {
          key: variable.key,
          type: variable.type,
          target: ["production"],
          ...(variable.type === "plain" ? { value: variable.value } : {}),
        });
      }
      return { status: 201, body: { created: [] } };
    }
    if (call.method === "GET" && url.pathname === `/v4/aliases/${host}`)
      return { status: 200, body: { alias: host, projectId: PROJECT.id, deploymentId: deployments[0]?.uid } };
    if (call.method === "GET" && url.pathname.startsWith("/v13/deployments/"))
      return {
        status: 200,
        body: {
          id: url.pathname.split("/").at(-1),
          readyState: "READY",
          readySubstate: "PROMOTED",
          aliasAssigned: true,
        },
      };
    if (call.method === "POST" && url.pathname === "/v13/deployments") {
      created += 1;
      deployments = [{ uid: `dpl_redeploy_${created}` }];
      return { status: 200, body: { id: `dpl_redeploy_${created}`, url: "mi-tienda-abc.vercel.app" } };
    }
    return undefined;
  };
  return { route, envs };
}

function texts(status: StepStatus): string {
  return JSON.stringify(status);
}

describe("vercel step", () => {
  test("publishes the provided variables in Production, sensitive ones as sensitive, and redeploys", async () => {
    const { route, envs } = vercel();
    const { context, calls, memory, provided } = harness(route);
    const inspected = await vercelStep.inspect(context);
    expect(inspected).toEqual({
      kind: "pending",
      changes: [
        "Agregar PAGAQR_STORE_ORIGIN a tu proyecto mi-tienda en Vercel",
        "Agregar PEY_API_KEY a tu proyecto mi-tienda en Vercel",
        "Agregar PEY_BANK_ACCOUNT_ID a tu proyecto mi-tienda en Vercel",
        "Volver a publicar mi-tienda para que use los datos nuevos",
      ],
    });
    expect(texts(inspected)).not.toContain(STORE_CANARY);
    expect(provided.get("PAGAQR_STORE_ORIGIN")).toEqual({
      value: "https://mi-tienda.vercel.app",
      sensitive: false,
    });
    expect(memory.get("vercel.projectId")).toBe(PROJECT.id);

    const applied = await vercelStep.apply(context);
    expect(applied).toEqual({
      kind: "done",
      summary: "Tu tienda ya está publicada con sus datos de cobro en https://mi-tienda.vercel.app",
    });
    const upsert = calls.find((call) => call.method === "POST" && call.url.includes("/env"));
    expect(new URL(upsert?.url ?? "https://x").searchParams.get("upsert")).toBe("true");
    expect(JSON.parse(upsert?.body ?? "[]")).toEqual([
      {
        key: "PAGAQR_STORE_ORIGIN",
        value: "https://mi-tienda.vercel.app",
        type: "encrypted",
        target: ["production"],
      },
      { key: "PEY_API_KEY", value: STORE_CANARY, type: "sensitive", target: ["production"] },
      {
        key: "PEY_BANK_ACCOUNT_ID",
        value: "01M94500V7SMKHDX69QEMP2ERF",
        type: "encrypted",
        target: ["production"],
      },
    ]);
    expect(JSON.parse(calls.find((call) => call.url.endsWith("/v13/deployments"))?.body ?? "{}")).toEqual({
      name: "mi-tienda",
      deploymentId: "dpl_original",
      target: "production",
    });
    expect(calls.every((call) => call.authorization === `Bearer ${VERCEL_CANARY}`)).toBe(true);
    expect(envs.size).toBe(3);
  });

  test("a second apply creates nothing twice: same variables, no second redeploy", async () => {
    const { route, envs } = vercel();
    const { context, calls } = harness(route);
    await vercelStep.apply(context);
    expect((await vercelStep.apply(context)).kind).toBe("done");
    expect(envs.size).toBe(3);
    expect(calls.filter((call) => call.url.endsWith("/v13/deployments"))).toHaveLength(1);
    for (const call of calls.filter(
      (candidate) => candidate.method === "POST" && candidate.url.includes("/env"),
    )) {
      expect(new URL(call.url).searchParams.get("upsert")).toBe("true");
    }
  });

  test("redeploys again when a provided credential is intentionally changed", async () => {
    const { route } = vercel();
    const { context, calls, memory } = harness(route);
    expect(await vercelStep.apply(context)).toMatchObject({ kind: "done" });
    context.provide("PEY_API_KEY", { value: STORE_CANARY + "-new", sensitive: true });
    expect(await vercelStep.inspect(context)).toMatchObject({ kind: "pending" });
    expect(await vercelStep.apply(context)).toMatchObject({ kind: "done" });
    expect(
      calls.filter((call) => call.method === "POST" && call.url.endsWith("/v13/deployments")),
    ).toHaveLength(2);
    expect(memory.get("vercel.publishedId")).toBe("dpl_redeploy_2");
    expect([...memory.values()].join(" ")).not.toContain(STORE_CANARY);
  });

  test("rejects a project that does not own the configured Production domain before uploading secrets", async () => {
    const { route } = vercel();
    const { context, calls } = harness(route);
    context.provide("PAGAQR_STORE_ORIGIN", { value: "https://another-shop.example", sensitive: false });
    expect(await vercelStep.inspect(context)).toMatchObject({ kind: "blocked" });
    expect(await vercelStep.apply(context)).toMatchObject({ kind: "blocked" });
    expect(calls.every((call) => call.method === "GET")).toBe(true);
  });

  test("waits for the exact new deployment to own the production alias", async () => {
    const { route } = vercel();
    let aliasReads = 0;
    let pauses = 0;
    const step = createVercelStep(() => {
      expect(++pauses).toBeLessThanOrEqual(2);
      return Promise.resolve();
    });
    const { context, calls } = harness((call) => {
      const path = new URL(call.url).pathname;
      if (path === "/v13/deployments/dpl_redeploy_1")
        return { status: 200, body: { id: "dpl_redeploy_1", readyState: "READY", aliasAssigned: true } };
      if (path === "/v4/aliases/mi-tienda.vercel.app") {
        aliasReads++;
        return {
          status: 200,
          body: {
            alias: "mi-tienda.vercel.app",
            projectId: PROJECT.id,
            deploymentId: aliasReads < 3 ? "dpl_original" : "dpl_redeploy_1",
          },
        };
      }
      return route(call);
    });
    expect(await step.apply(context)).toMatchObject({ kind: "done" });
    expect(aliasReads).toBe(3);
    expect(pauses).toBe(1);
    expect(
      calls.filter((call) => call.method === "POST" && call.url.endsWith("/v13/deployments")),
    ).toHaveLength(1);
  });

  test("asks which project when there are several, and the team when the token sees teams", async () => {
    const asked: string[] = [];
    const route: Route = (call) => {
      const url = new URL(call.url);
      if (url.pathname === "/v2/teams")
        return { status: 200, body: { teams: [{ id: "team_1", name: "Mi equipo" }] } };
      if (url.pathname === "/v10/projects") {
        expect(url.searchParams.get("teamId")).toBe("team_1");
        return { status: 200, body: { projects: [{ id: "prj_a", name: "blog" }, PROJECT] } };
      }
      if (url.pathname.endsWith("/env")) return { status: 200, body: { envs: [] } };
      if (url.pathname.endsWith("/domains"))
        return {
          status: 200,
          body: { domains: [{ name: "mi-tienda.vercel.app", projectId: PROJECT.id, verified: true }] },
        };
      return undefined;
    };
    const { context, memory } = harness(route, (question, options) => {
      asked.push(question);
      return options?.includes("Mi equipo") ? "Mi equipo" : PROJECT.name;
    });
    expect((await vercelStep.inspect(context)).kind).toBe("pending");
    expect(asked).toHaveLength(2);
    expect(memory.get("vercel.teamId")).toBe("team_1");
    expect(memory.get("vercel.projectId")).toBe(PROJECT.id);
  });

  test("a 403 is blocked and says how to create a token limited to the store's team", async () => {
    const { context } = harness(() => ({
      status: 403,
      body: { error: { message: `forbidden ${VERCEL_CANARY}` } },
    }));
    for (const status of [await vercelStep.inspect(context), await vercelStep.apply(context)]) {
      expect(status.kind).toBe("blocked");
      expect(status.kind === "blocked" ? status.next : "").toContain("Scope");
      expect(texts(status)).not.toContain(VERCEL_CANARY);
    }
  });

  test.each([400, 401, 409, 500, 503])(
    "an HTTP %i reports the code, never the body or a secret",
    async (code) => {
      const { route } = vercel();
      const leak = { error: { message: `echo ${VERCEL_CANARY} ${STORE_CANARY}` } };
      const { context } = harness((call) =>
        call.method === "POST" || call.url.includes("/env") ? { status: code, body: leak } : route(call),
      );
      for (const status of [await vercelStep.inspect(context), await vercelStep.apply(context)]) {
        expect(status.kind).toBe("blocked");
        expect(texts(status)).toContain(String(code));
        expect(texts(status)).not.toContain(VERCEL_CANARY);
        expect(texts(status)).not.toContain(STORE_CANARY);
        expect(texts(status)).not.toContain("echo");
      }
    },
  );

  test("inspect only reads from Vercel", async () => {
    const { route } = vercel();
    const { context, calls } = harness(route);
    await vercelStep.inspect(context);
    await vercelStep.apply(context);
    calls.length = 0;
    expect((await vercelStep.inspect(context)).kind).toBe("done");
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((call) => call.method === "GET")).toBe(true);
  });

  test("an account without projects is blocked with what to do first", async () => {
    const { context } = harness((call) =>
      call.url.includes("/v2/teams")
        ? { status: 200, body: { teams: [] } }
        : call.url.includes("/v10/projects")
          ? { status: 200, body: { projects: [] } }
          : undefined,
    );
    const status = await vercelStep.inspect(context);
    expect(status.kind).toBe("blocked");
    expect(texts(status)).toContain("Publica primero tu tienda");
  });
});
