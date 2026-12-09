import { describe, expect, test } from "vitest";
import type { EnvValue, SetupContext, StepStatus } from "../../src/setup/step.js";
import { createPeyStep } from "../../src/setup/steps/pey.js";

const PEY_CANARY = "canary-pey-0001";
const ACCOUNT = "01M94500V7SMKHDX69QEMP2ERF";
const KEY_ID = "01ARZ3NDEKTSV4RRFFQ69G5FAW";
const TEST_CLABE = "012180015826225713";

interface Call {
  readonly method: string;
  readonly url: string;
  readonly body?: string;
  readonly authorization?: string;
}

type Route = (call: Call) => { status: number; body: unknown } | undefined;

function harness(routes: Route, answers: (question: string, options?: readonly string[]) => string) {
  const calls: Call[] = [];
  const memory = new Map<string, string>();
  const provided = new Map<string, EnvValue>();
  let clock = 0;
  const fakeFetch = ((input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const call: Call = {
      method: init?.method ?? "GET",
      url: input instanceof Request ? input.url : input.toString(),
      ...(typeof init?.body === "string" ? { body: init.body } : {}),
      ...(headers.get("authorization") ? { authorization: headers.get("authorization") ?? "" } : {}),
    };
    calls.push(call);
    const answer = routes(call) ?? { status: 404, body: { message: "not found" } };
    return Promise.resolve(
      new Response(typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body), {
        status: answer.status,
      }),
    );
  }) as typeof globalThis.fetch;
  const context: SetupContext = {
    projectDir: "/tienda",
    environment: "test",
    fetch: fakeFetch,
    signal: new AbortController().signal,
    secret: (name) => Promise.resolve(name === "PEY_API_KEY" ? PEY_CANARY : "unused"),
    provide: (name, value) => void provided.set(name, value),
    provided: () => provided,
    remember: (key, value) => void memory.set(key, value),
    recall: (key) => memory.get(key),
    ask: (question, options) => Promise.resolve(answers(question, options)),
  };
  const step = createPeyStep({
    sleep: (ms) => {
      clock += ms;
      return Promise.resolve();
    },
    now: () => clock,
  });
  return { step, context, calls, memory, provided };
}

/** The person picks pey's test CLABE, names the holder as a person and pastes the key id. */
function person(question: string, options?: readonly string[]): string {
  if (options?.length === 2 && options[1] === "Otra CLABE") return options[0] ?? "";
  if (options?.includes("Persona")) return "Persona";
  if (question.includes("identificador")) return KEY_ID;
  return "Comercio de prueba";
}

/** pey with one account that becomes ACTIVE (or stays in `status`) once registered. */
function pey(status = "ACTIVE") {
  let registered = false;
  const route: Route = (call) => {
    if (call.method === "POST" && call.url === "https://api.pey.mx/bank-account") {
      registered = true;
      return { status: 200, body: { id: ACCOUNT, clabe: TEST_CLABE, codiStatus: "PROCESSING" } };
    }
    if (call.method === "GET" && call.url === `https://api.pey.mx/bank-account/${ACCOUNT}` && registered) {
      return { status: 200, body: { id: ACCOUNT, clabe: TEST_CLABE, codiStatus: status } };
    }
    return undefined;
  };
  return route;
}

function texts(status: StepStatus): string {
  return JSON.stringify(status);
}

function withWebhookSecret(provided: Map<string, EnvValue>) {
  provided.set("PEY_WEBHOOK_SECRETS", { value: "whsec_synthetic", sensitive: true });
}

describe("pey step", () => {
  test("registers the test CLABE, waits for CoDi and hands the store its account", async () => {
    const { step, context, calls, memory, provided } = harness(pey(), person);
    withWebhookSecret(provided);
    expect(await step.inspect(context)).toEqual({
      kind: "pending",
      changes: ["Registrar tu cuenta CLABE en pey para cobrar con CoDi"],
    });
    const status = await step.apply(context);
    expect(status).toEqual({
      kind: "done",
      summary: "Tu cuenta CLABE terminación 5713 ya cobra con CoDi en pey.",
    });
    const post = calls.find((call) => call.method === "POST");
    expect(JSON.parse(post?.body ?? "{}")).toEqual({
      alias: "PagaQR",
      name: "Comercio de prueba",
      clabe: TEST_CLABE,
      entity: "PERSON",
    });
    expect(calls.every((call) => call.authorization === `Bearer ${PEY_CANARY}`)).toBe(true);
    expect(memory.get("pey.bankAccountId")).toBe(ACCOUNT);
    expect(provided.get("PEY_BANK_ACCOUNT_ID")).toEqual({ value: ACCOUNT, sensitive: false });
    expect(provided.get("PEY_APPROVED_CLABE")).toEqual({ value: TEST_CLABE, sensitive: true });
    expect(provided.get("PEY_API_KEY_ID")).toEqual({ value: KEY_ID, sensitive: false });
    expect(provided.get("PEY_API_KEY")).toEqual({ value: PEY_CANARY, sensitive: true });
    expect(provided.get("PEY_BASE_URL")).toEqual({ value: "https://api.pey.mx", sensitive: false });
    expect([...memory.values()].join(" ")).not.toContain(TEST_CLABE);
    expect(await step.inspect(context)).toEqual(status);
  });

  test("a second apply reuses the registered account instead of registering it again", async () => {
    const { step, context, calls, provided } = harness(pey(), person);
    withWebhookSecret(provided);
    await step.apply(context);
    expect((await step.apply(context)).kind).toBe("done");
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
  });

  test("blocks an active account whose CLABE differs from the selected one", async () => {
    const other = "002180000000000001";
    const original = pey();
    const { step, context, provided, memory } = harness((call) => {
      const result = original(call);
      return result && call.method === "GET"
        ? { status: 200, body: { id: ACCOUNT, clabe: other, codiStatus: "ACTIVE" } }
        : result;
    }, person);
    withWebhookSecret(provided);
    const status = await step.apply(context);
    expect(status.kind).toBe("blocked");
    expect(status.kind === "blocked" ? status.reason : "").toContain("CLABE");
    expect(provided.has("PEY_APPROVED_CLABE")).toBe(false);
    expect(provided.has("PEY_API_KEY")).toBe(false);
    memory.set("pey.bankAccountId", ACCOUNT);
    expect(await step.inspect(context)).toMatchObject({ kind: "blocked" });
  });

  test("an account pey keeps PENDING is blocked, with the test CLABE as the way to try now", async () => {
    const { step, context, calls, memory } = harness(pey("PENDING"), person);
    const applied = await step.apply(context);
    expect(applied.kind).toBe("blocked");
    expect(texts(applied)).toContain("5 días hábiles");
    expect(texts(applied)).toContain(TEST_CLABE);
    expect(context.provided().has("PEY_API_KEY")).toBe(false);
    // It polled for 30 seconds and then stopped.
    const reads = calls.filter((call) => call.method === "GET").length;
    expect(reads).toBeGreaterThan(2);
    expect(reads).toBeLessThan(15);
    expect(memory.get("pey.bankAccountId")).toBe(ACCOUNT);
    expect((await step.inspect(context)).kind).toBe("blocked");
  });

  test("without the payment notice secret it is blocked and says where in the Portal to set the webhook", async () => {
    const { step, context, provided } = harness(pey(), person);
    provided.set("PAGAQR_STORE_ORIGIN", { value: "https://mi-tienda.vercel.app", sensitive: false });
    const status = await step.apply(context);
    expect(status.kind).toBe("blocked");
    expect(status.kind === "blocked" ? status.next : "").toContain(
      "https://mi-tienda.vercel.app/api/pagaqr/webhooks/pey",
    );
    expect(status.kind === "blocked" ? status.next : "").toContain("Portal de pey");
  });

  test.each([
    ["the account read", 500, "GET"],
    ["the account read", 401, "GET"],
    ["the registration", 400, "POST"],
    ["the registration", 503, "POST"],
  ])("an HTTP error in %s reports the code, never the body or the key (%i)", async (_, code, method) => {
    const leak = { message: `echo ${PEY_CANARY} ${TEST_CLABE}`, key: PEY_CANARY };
    const route: Route = (call) => (call.method === method ? { status: code, body: leak } : undefined);
    const { step, context, memory } = harness(route, person);
    if (method === "GET") memory.set("pey.bankAccountId", ACCOUNT);
    for (const status of [await step.inspect(context), await step.apply(context)]) {
      expect(texts(status)).not.toContain(PEY_CANARY);
      expect(texts(status)).not.toContain("echo");
    }
    const applied = await step.apply(context);
    expect(applied.kind).toBe("blocked");
    expect(texts(applied)).toContain(String(code));
  });

  test("inspect only reads from pey", async () => {
    for (const status of ["ACTIVE", "PENDING", "ERROR"]) {
      const { step, context, calls, memory } = harness(pey(status), person);
      await step.inspect(context);
      memory.set("pey.bankAccountId", ACCOUNT);
      await step.apply(context);
      calls.length = 0;
      await step.inspect(context);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.every((call) => call.method === "GET")).toBe(true);
    }
  });

  test("a CLABE that is not 18 digits is refused before calling pey", async () => {
    const { step, context, calls } = harness(pey(), (question, options) =>
      options ? (options[1] ?? "") : question.includes("18") ? "0121 8001" : "Comercio",
    );
    const status = await step.apply(context);
    expect(status.kind).toBe("blocked");
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(0);
  });

  test("a malformed key id is asked again with the reason, and a second bad one stays pending", async () => {
    for (const retry of [KEY_ID.toLowerCase(), "tampoco"]) {
      const questions: string[] = [];
      const { step, context, memory, provided } = harness(pey(), (question, options) => {
        if (!question.includes("identificador")) return person(question, options);
        questions.push(question);
        return questions.length === 1 ? "pk_test_esto-no-es-un-id" : retry;
      });
      withWebhookSecret(provided);
      const status = await step.apply(context);
      expect(questions).toHaveLength(2);
      expect(questions[1]).toContain("no tiene el formato del identificador");
      if (retry === "tampoco") {
        expect(memory.has("pey.apiKeyId")).toBe(false);
        expect(status).toEqual({ kind: "pending", changes: ["Anotar el identificador de tu llave de pey"] });
      } else {
        expect(memory.get("pey.apiKeyId")).toBe(KEY_ID);
        expect(status.kind).toBe("done");
      }
    }
  });
});
