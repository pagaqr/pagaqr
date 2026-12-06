import { expect, test, vi } from "vitest";
import { SETUP_NOTICE } from "../../src/setup/notice.js";
import { runSetup } from "../../src/setup/run.js";
import type { SetupStep } from "../../src/setup/step.js";
import { storeSecretsStep } from "../../src/setup/store-secrets.js";

const ids = ["pey", "database", "store-secrets", "vercel", "verificar"];

function fixture(replies: (string | undefined)[] = []) {
  const output: string[] = [];
  const read = vi.fn<(prompt: string, kind: "text" | "secret") => Promise<string | undefined>>(() =>
    Promise.resolve(replies.shift()),
  );
  const save = vi.fn();
  const events: string[] = [];
  const steps: SetupStep[] = ids.map((id) => ({
    id,
    title: id,
    inspect() {
      events.push("inspect:" + id);
      return Promise.resolve({ kind: "pending", changes: ["prepara " + id] });
    },
    apply() {
      events.push("apply:" + id);
      return Promise.resolve({ kind: "done", summary: "listo " + id });
    },
  }));
  const open = vi.fn(() => ({ steps, memory: { read: () => new Map<string, string>(), save } }));
  const options = {
    stdinTTY: true,
    stdoutTTY: true,
    args: [] as string[],
    env: {},
    projectDir: ".",
    terminal: { read, write: (line: string) => output.push(line) },
    open,
    fetch: vi.fn<typeof fetch>(),
    signal: new AbortController().signal,
  };
  return { options, output, events, read, save, steps, open };
}

test("rejects installation when stdin has no terminal", async () => {
  const f = fixture();
  expect(await runSetup({ ...f.options, stdinTTY: false })).toBe(2);
  expect(f.output.join("\n")).toContain("terminal local interactiva");
  expect(f.open).not.toHaveBeenCalled();
  expect(f.read).not.toHaveBeenCalled();
});

test("refuses stdout redirection, CI, arguments and ambient credentials even in review mode", async () => {
  for (const change of [
    { stdoutTTY: false },
    { env: { CI: "false" } },
    { args: ["--api-key", "synthetic-argument"] },
    { args: ["--revisar", "synthetic-argument"] },
    { env: { PEY_API_KEY: "" } },
    { env: { vercel_token: "synthetic-ambient" } },
    { env: { DATABASE_OWNER_URL: "synthetic-ambient" } },
  ]) {
    const f = fixture();
    expect(await runSetup({ ...f.options, args: ["--revisar"], ...change })).toBe(2);
    expect(f.open).not.toHaveBeenCalled();
    expect(f.output.join("\n")).not.toContain("synthetic-");
  }
});

test("shows the exact notice and confirms each step before applying it in order", async () => {
  const f = fixture(["1", "https://store.example", "2", "s", "s", "s", "s", "s"]);
  expect(await runSetup(f.options)).toBe(0);
  expect(f.output[0]).toBe(SETUP_NOTICE);
  expect(f.events).toEqual(ids.flatMap((id) => ["inspect:" + id, "apply:" + id]));
  expect(f.output).toContain("prepara database");
  expect(f.output).toContain("listo verificar");
  expect(
    f.read.mock.calls.map(([prompt]) => prompt).filter((prompt) => prompt.includes("(s/n)")),
  ).toHaveLength(5);
});

test("stops on a negative answer and never applies in review mode", async () => {
  const declined = fixture(["1", "https://store.example", "2", "n"]);
  expect(await runSetup(declined.options)).toBe(1);
  expect(declined.events).toEqual(["inspect:pey"]);
  const review = fixture(["2", "https://store.example", "2"]);
  expect(await runSetup({ ...review.options, args: ["--revisar"] })).toBe(0);
  expect(review.events).toEqual(ids.map((id) => "inspect:" + id));
  expect(review.save).not.toHaveBeenCalled();
});

test("keeps captured and provided credentials out of terminal output and public progress", async () => {
  const captured = "sentinel-" + "captured-token";
  const provided = "sentinel-" + "generated-credential";
  const f = fixture(["1", "https://store.example", "2", captured, "s", "n"]);
  f.steps[0] = {
    id: "pey",
    title: "Pey",
    async inspect(ctx) {
      const key = await ctx.secret("PEY_API_KEY");
      expect(await ctx.secret("PEY_API_KEY")).toBe(key);
      ctx.provide("STORE_KEY", { value: provided, sensitive: true });
      ctx.remember("vercel.projectId", provided);
      ctx.remember("pey.bankAccountId", "bank-public-id");
      return { kind: "pending", changes: ["Cambios: " + key + " y " + provided] };
    },
    apply() {
      return Promise.resolve({ kind: "done", summary: "Listo: " + captured + " " + provided });
    },
  };
  expect(await runSetup(f.options)).toBe(1);
  expect(f.read.mock.calls.filter(([, kind]) => kind === "secret")).toHaveLength(1);
  expect(f.output.join("\n")).toContain("[oculto]");
  expect(f.output.join("\n")).not.toContain(captured);
  expect(f.output.join("\n")).not.toContain(provided);
  expect(f.save).toHaveBeenCalledExactlyOnceWith(new Map([["pey.bankAccountId", "bank-public-id"]]));
});

test("captures the Portal notice secret masked and passes it only as sensitive runtime data", async () => {
  const webhook = "whsec_" + Buffer.alloc(32, 19).toString("base64");
  const f = fixture(["1", "https://store.example", "1", webhook, "n"]);
  const first = f.steps[0];
  if (!first) throw new Error("Missing provider fixture");
  f.steps[0] = {
    ...first,
    inspect(ctx) {
      expect(ctx.provided().get("PEY_WEBHOOK_SECRETS")).toEqual({ value: webhook, sensitive: true });
      return Promise.resolve({ kind: "pending", changes: ["Anticipated output " + webhook] });
    },
  };
  expect(await runSetup(f.options)).toBe(1);
  expect(f.read.mock.calls.filter(([, kind]) => kind === "secret")).toHaveLength(1);
  expect(f.output.join("\n")).not.toContain(webhook);
  expect(f.save).not.toHaveBeenCalled();
});

test("keeps a captured credential out of locally stored public configuration", async () => {
  const credential = "synthetic-" + "provider-credential";
  const f = fixture([
    "2",
    "https://store.example",
    "2",
    credential,
    "s",
    "s",
    "s",
    credential,
    "Responsible",
    "Address",
    "privacy@example.test",
    "notice-1",
    "Notice",
    "n",
  ]);
  const provider = f.steps[0];
  if (!provider) throw new Error("Missing provider fixture");
  f.steps[0] = {
    ...provider,
    async inspect(context) {
      await context.secret("PEY_API_KEY");
      return provider.inspect(context);
    },
  };
  const privateSave = vi.fn<(values: ReadonlyMap<string, string>) => void>();
  f.steps[2] = storeSecretsStep({ read: () => new Map(), save: privateSave });
  expect(await runSetup(f.options)).toBe(1);
  expect(privateSave.mock.calls.flatMap(([values]) => [...values.values()])).not.toContain(credential);
  expect(f.output.join("\n")).not.toContain(credential);
});

test("continues the read-only review after a blocked step and preserves its verdict", async () => {
  const f = fixture(["1", "https://store.example", "2"]);
  const step = f.steps[0];
  if (!step) throw new Error("Missing provider fixture");
  f.steps[0] = {
    ...step,
    inspect() {
      f.events.push("inspect:pey");
      return Promise.resolve({
        kind: "blocked",
        reason: "Falta una cuenta.",
        next: "Revisa la cuenta en pey.",
      });
    },
  };
  expect(await runSetup({ ...f.options, args: ["--revisar"] })).toBe(1);
  expect(f.events).toEqual(ids.map((id) => "inspect:" + id));
  expect(f.save).not.toHaveBeenCalled();
});
