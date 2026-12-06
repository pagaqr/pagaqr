import { canonicalWebhookUrl } from "../webhook.js";
import { SETUP_NOTICE } from "./notice.js";
import { setupRefusal } from "./terminal-guard.js";
import type { EnvValue, SecretName, SetupContext, StepStatus, SetupStep } from "./step.js";
import type { SetupInvocation } from "./terminal-guard.js";

export interface SetupTerminal {
  write(line: string): void;
  read(prompt: string, kind: "text" | "secret"): Promise<string | undefined>;
}

export interface SetupMemory {
  read(): ReadonlyMap<string, string>;
  save(facts: ReadonlyMap<string, string>): void;
}

const ORDER = ["pey", "database", "store-secrets", "vercel", "verificar"];
const FACTS = new Set([
  "pey.bankAccountId",
  "pey.apiKeyId",
  "vercel.projectId",
  "vercel.teamId",
  "vercel.redeployId",
  "vercel.redeployConfig",
  "vercel.publishedId",
  "verificar.deployment",
]);
const VALID_FACT = /^[a-zA-Z0-9_-]{1,96}$/;

function output(terminal: SetupTerminal) {
  const values = new Set<string>();
  function hide(value: string) {
    if (!value) return;
    values.add(value);
    values.add(encodeURIComponent(value));
    try {
      const url = new URL(value);
      if (url.password) {
        values.add(url.password);
        values.add(decodeURIComponent(url.password));
      }
    } catch {
      // Most captured values are opaque tokens.
    }
  }
  function redact(line: string) {
    let clean = line;
    for (const value of [...values].sort((a, b) => b.length - a.length)) {
      clean = clean.replaceAll(value, "[oculto]");
    }
    return clean.replace(/[\p{Cc}\p{Cf}]/gu, " ");
  }
  return { hide, redact, write: (line: string) => terminal.write(redact(line)) };
}

type SetupOpening =
  { readonly refusal: string } | { readonly steps: readonly SetupStep[]; readonly memory: SetupMemory };

interface SetupOptions extends SetupInvocation {
  readonly projectDir: string;
  readonly terminal: SetupTerminal;
  readonly fetch: typeof globalThis.fetch;
  readonly signal: AbortSignal;
  open(): Promise<SetupOpening> | SetupOpening;
}

export async function runSetup(options: SetupOptions): Promise<number> {
  const out = output(options.terminal);
  const refusal = setupRefusal(options);
  if (refusal) {
    out.write(refusal);
    return 2;
  }

  out.write(SETUP_NOTICE);
  const review = options.args[0] === "--revisar";
  let save: (() => void) | undefined;
  async function input(prompt: string, kind: "text" | "secret") {
    options.signal.throwIfAborted();
    const answer = await options.terminal.read(out.redact(prompt), kind);
    if (answer === undefined) throw new Error("Setup cancelled");
    return answer.trim();
  }
  async function ask(question: string, choices?: readonly string[]): Promise<string> {
    if (!choices) {
      const answer = await input(question, "text");
      if (out.redact(answer) !== answer) {
        out.write(
          "Ese dato público contiene una credencial. Vuelve a ejecutar el instalador con el dato correcto.",
        );
        throw new Error("A credential was entered in a public field");
      }
      return answer;
    }
    const selections = choices.map((choice, i) => String(i + 1) + ". " + choice);
    for (const label of selections) out.write(label);
    const answer = await input(question + " Escribe el número de la opción.", "text");
    const choice = choices[Number(answer) - 1];
    if (!/^[1-9][0-9]*$/.test(answer) || choice === undefined) throw new Error("Invalid choice");
    return choice;
  }
  function show(result: StepStatus) {
    switch (result.kind) {
      case "done":
        out.write(result.summary);
        break;
      case "pending":
        for (const line of result.changes) out.write(line);
        break;
      case "blocked":
        out.write(result.reason);
        out.write(result.next);
        break;
    }
  }
  async function execute() {
    const opening = await options.open();
    if ("refusal" in opening) {
      out.write(opening.refusal);
      return 1;
    }
    const { memory, steps } = opening;
    if (steps.length !== ORDER.length || steps.some((step, i) => step.id !== ORDER[i]))
      throw new Error("Invalid setup sequence");
    const facts = new Map(
      [...memory.read()].filter(([key, value]) => FACTS.has(key) && VALID_FACT.test(value)),
    );
    const secrets = new Map<SecretName, string>();
    const values = new Map<string, EnvValue>();
    let changed = false;
    if (!review)
      save = () => {
        if (changed) memory.save(new Map([...facts].filter(([, value]) => out.redact(value) === value)));
      };
    const mode = await ask("¿Qué modo quieres configurar?", ["test", "production"]);
    const environment = mode === "production" ? "production" : "test";
    const entered = await ask("Escribe el origen HTTPS público de tu tienda, sin rutas.");
    const origin = new URL(entered);
    if (
      (entered !== origin.origin && entered !== origin.origin + "/") ||
      canonicalWebhookUrl(origin.origin + "/api/pagaqr/webhooks/pey") === undefined
    )
      throw new Error("Invalid store origin");

    const context: SetupContext = {
      projectDir: options.projectDir,
      environment,
      fetch: options.fetch,
      signal: options.signal,
      async secret(name) {
        const known = secrets.get(name);
        if (known !== undefined) return known;
        const value = await input("Escribe " + name + " con entrada oculta y pulsa Enter.", "secret");
        if (!value) throw new Error("Empty secret");
        out.hide(value);
        secrets.set(name, value);
        return value;
      },
      provide(name, field) {
        if (name === "VERCEL_TOKEN" || name === "DATABASE_OWNER_URL")
          throw new Error("Installer credentials cannot be published");
        const sensitive =
          field.sensitive ||
          values.get(name)?.sensitive === true ||
          name === "PEY_API_KEY" ||
          name === "DATABASE_URL" ||
          out.redact(field.value) !== field.value;
        if (sensitive && !field.sensitive) throw new Error("A credential cannot be provided as public data");
        if (sensitive) out.hide(field.value);
        values.set(name, { value: field.value, sensitive });
      },
      provided: () => new Map(values),
      remember(key, value) {
        if (!FACTS.has(key) || !VALID_FACT.test(value) || out.redact(value) !== value) return;
        if (facts.get(key) !== value) changed = true;
        facts.set(key, value);
      },
      recall: (key) => facts.get(key),
      ask,
    };
    context.provide("PAGAQR_STORE_ORIGIN", { value: origin.origin, sensitive: false });
    context.provide("PAGAQR_ENVIRONMENT", { value: environment, sensitive: false });
    out.write(
      "Configura el aviso en el Portal de pey con esta URL: " + origin.origin + "/api/pagaqr/webhooks/pey",
    );
    const configured = await ask("¿Ya tienes el secreto del aviso del Portal?", ["sí", "todavía no"]);
    if (configured === "sí") {
      const webhook = await input(
        "Pega el secreto del aviso de pey (whsec_) con entrada oculta y pulsa Enter.",
        "secret",
      );
      out.hide(webhook);
      if (!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(webhook)) {
        out.write("El secreto del aviso no tiene el formato de pey. Verifica el valor en el Portal.");
        return 1;
      }
      context.provide("PEY_WEBHOOK_SECRETS", { value: webhook, sensitive: true });
    }

    let blocked = false;
    for (const step of steps) {
      options.signal.throwIfAborted();
      out.write(step.title);
      const status = await step.inspect(context);
      show(status);
      if (review) {
        blocked ||= status.kind === "blocked";
        continue;
      }
      if (status.kind === "blocked") return 1;
      if (status.kind === "done") continue;
      const answer = await input("¿Aplicar estos cambios? (s/n)", "text");
      if (answer.toLowerCase() !== "s") {
        out.write("Instalación detenida antes de aplicar este paso.");
        return 1;
      }
      options.signal.throwIfAborted();
      const result = await step.apply(context);
      show(result);
      if (result.kind !== "done") return 1;
    }
    return blocked ? 1 : 0;
  }
  let code: number;
  try {
    code = await execute();
  } catch {
    out.write(
      "Instalación detenida. Verifica la carpeta, el origen público y las credenciales en tu terminal.",
    );
    code = 1;
  }
  try {
    save?.();
  } catch {
    out.write("No se pudo guardar el progreso. Verifica que Git ignore el archivo de estado.");
    return 1;
  }
  return code;
}
