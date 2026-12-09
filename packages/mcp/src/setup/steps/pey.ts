// The pey step: registers the store's bank account with the store's own key, waits for CoDi to activate it and
// hands the store its account id and approved CLABE. pey has no API to register the payment notice (webhook): the
// key's webhook is set in the pey Portal, so this step asks the person to do it there and waits for the frame to
// provide the notice secret.
import { canonicalWebhookUrl } from "../../webhook.js";
import type { SetupContext, SetupStep, StepStatus } from "../step.js";

/** pey has no sandbox: the test and production environments use the same official API. */
const TEST_BASE_URL = "https://api.pey.mx";
const PRODUCTION_BASE_URL = "https://api.pey.mx";

/** The CLABE pey offers for trying CoDi; it activates at once. */
const TEST_CLABE = "012180015826225713";
const WEBHOOK_ROUTE = "/api/pagaqr/webhooks/pey";
const ACCOUNT_KEY = "pey.bankAccountId";
const KEY_ID_KEY = "pey.apiKeyId";
/** pey key ids are ULIDs: 26 Crockford base32 characters. */
const KEY_ID_FORMAT = /^[0-9A-HJKMNP-TV-Z]{26}$/i;
const KEY_ID_QUESTION =
  "Pega el identificador de tu llave de pey: 26 letras y números, no la llave. El Portal no lo muestra en pantalla; en un navegador de computadora abre las herramientas de desarrollador en la pestaña Red, recarga API Keys en el Portal y copia el campo id de esta llave en la respuesta que lista tus llaves.";
const POLL_LIMIT_MS = 30_000;
const POLL_EVERY_MS = 3_000;

type Account =
  | { readonly kind: "found"; readonly clabe: string; readonly status: string }
  | { readonly kind: "missing" }
  | { readonly kind: "failed"; readonly status: number };

export interface PeyStepOptions {
  /** Waits between status reads; tests replace it. */
  readonly sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  readonly now?: () => number;
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason as Error);
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    });
  });
}

function baseUrl(context: SetupContext): string {
  return context.environment === "production" ? PRODUCTION_BASE_URL : TEST_BASE_URL;
}

function lastDigits(clabe: string): string {
  return clabe.slice(-4);
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Reads the body as JSON without ever surfacing it: an unreadable body is an empty record. */
async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    return record(await response.json());
  } catch {
    return {};
  }
}

function send(context: SetupContext): SetupContext["fetch"] {
  return context["fetch"];
}

async function readAccount(context: SetupContext, id: string): Promise<Account> {
  const response = await send(context)(`${baseUrl(context)}/bank-account/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: { authorization: `Bearer ${await context.secret("PEY_API_KEY")}` },
    signal: context.signal,
  });
  if (response.status === 404) return { kind: "missing" };
  if (response.status !== 200) return { kind: "failed", status: response.status };
  const body = await readJson(response);
  const clabe = body["clabe"];
  const status = body["codiStatus"];
  if (typeof clabe !== "string" || typeof status !== "string") return { kind: "failed", status: 200 };
  return { kind: "found", clabe, status };
}

function failure(status: number): StepStatus {
  if (status === 401 || status === 403) {
    return {
      kind: "blocked",
      reason: `pey no aceptó la llave (respuesta ${status}).`,
      next: "Revisa en el Portal de pey que la llave esté activa y vuelve a correr el asistente con esa llave.",
    };
  }
  return {
    kind: "blocked",
    reason: `pey no respondió como se esperaba (respuesta ${status}).`,
    next: "Espera unos minutos y vuelve a correr el asistente. Si sigue igual, escribe al soporte de pey.",
  };
}

function storeOrigin(context: SetupContext): string | undefined {
  return context.provided().get("PAGAQR_STORE_ORIGIN")?.value;
}

/** The account is ready; what is left is the key id and the payment notice, which only the Portal shows. */
function afterActive(context: SetupContext, id: string, clabe: string): StepStatus {
  context.provide("PEY_BASE_URL", { value: baseUrl(context), sensitive: false });
  context.provide("PEY_BANK_ACCOUNT_ID", { value: id, sensitive: false });
  context.provide("PEY_APPROVED_CLABE", { value: clabe, sensitive: true });
  const keyId = context.recall(KEY_ID_KEY);
  if (keyId) context.provide("PEY_API_KEY_ID", { value: keyId, sensitive: false });
  if (!context.provided().has("PEY_WEBHOOK_SECRETS")) {
    const origin = storeOrigin(context);
    const url = origin === undefined ? undefined : canonicalWebhookUrl(origin + WEBHOOK_ROUTE);
    return {
      kind: "blocked",
      reason:
        "Falta que pey sepa a dónde avisar a tu tienda cuando te paguen. pey solo deja hacerlo en su Portal.",
      next:
        url === undefined
          ? "Primero publica tu tienda en Vercel. Después, en el Portal de pey, abre API Keys, edita la llave de esta tienda y pon en «Webhook» la dirección de tu tienda terminada en /api/pagaqr/webhooks/pey. Guarda el secreto del webhook (empieza con whsec_) para dárselo al asistente."
          : `En el Portal de pey, abre API Keys, edita la llave de esta tienda y pon en «Webhook» esta dirección: ${url}. Guarda el secreto del webhook (empieza con whsec_) para dárselo al asistente.`,
    };
  }
  if (!keyId) {
    return {
      kind: "pending",
      changes: ["Anotar el identificador de tu llave de pey"],
    };
  }
  return {
    kind: "done",
    summary: `Tu cuenta CLABE terminación ${lastDigits(clabe)} ya cobra con CoDi en pey.`,
  };
}

function waitingForPey(clabe: string): StepStatus {
  return {
    kind: "blocked",
    reason: `pey todavía está activando tu cuenta CLABE terminación ${lastDigits(clabe)}. Con una cuenta real puede tardar hasta 5 días hábiles.`,
    next: `Vuelve a correr el asistente cuando pey te avise que la cuenta está activa. Si solo quieres probar ya, usa la CLABE de prueba de pey, ${TEST_CLABE}, que se activa al momento.`,
  };
}

function statusOf(context: SetupContext, id: string, account: Account): StepStatus {
  if (account.kind === "failed") return failure(account.status);
  if (account.kind === "missing") {
    return { kind: "pending", changes: ["Registrar tu cuenta CLABE en pey para cobrar con CoDi"] };
  }
  if (account.status === "ACTIVE") return afterActive(context, id, account.clabe);
  if (account.status === "PENDING" || account.status === "PROCESSING") return waitingForPey(account.clabe);
  return {
    kind: "blocked",
    reason: `pey rechazó la cuenta CLABE terminación ${lastDigits(account.clabe)}.`,
    next: "Revisa la CLABE con tu banco y vuelve a correr el asistente con una CLABE correcta.",
  };
}

/** With the account active, the store gets the same key that registered it, published as sensitive. */
async function settle(context: SetupContext, id: string, account: Account): Promise<StepStatus> {
  if (account.kind === "found" && account.status === "ACTIVE") {
    context.provide("PEY_API_KEY", { value: await context.secret("PEY_API_KEY"), sensitive: true });
  }
  return statusOf(context, id, account);
}

async function askClabe(context: SetupContext): Promise<string | undefined> {
  const custom = "Otra CLABE";
  let clabe: string;
  if (context.environment === "test") {
    const choice = await context.ask("¿Qué cuenta CLABE quieres usar para recibir los pagos de prueba?", [
      `La CLABE de prueba de pey (${TEST_CLABE}), que se activa al momento`,
      custom,
    ]);
    clabe = choice === custom ? await context.ask("Escribe tu CLABE de 18 dígitos.") : TEST_CLABE;
  } else {
    clabe = await context.ask("Escribe la CLABE de 18 dígitos de la cuenta donde quieres recibir los pagos.");
  }
  clabe = clabe.replace(/\s+/g, "");
  return /^\d{18}$/.test(clabe) && (context.environment === "test" || clabe !== TEST_CLABE)
    ? clabe
    : undefined;
}

const invalidClabe = {
  kind: "blocked",
  reason: "La CLABE debe tener 18 dígitos. La CLABE de prueba solo se admite en modo de prueba.",
  next: "Revisa la CLABE y el modo elegido antes de continuar.",
} as const;

const differentClabe = {
  kind: "blocked",
  reason: "La CLABE verificada por pey difiere de la que elegiste.",
  next: "Confirma en el Portal de pey qué cuenta está ligada a esta llave antes de continuar.",
} as const;

async function register(context: SetupContext, clabe: string): Promise<StepStatus | string> {
  const name = (
    await context.ask("¿A nombre de quién está la cuenta? Escríbelo como aparece en tu banco.")
  ).trim();
  const entity = await context.ask("¿La cuenta es de una persona o de una empresa?", ["Persona", "Empresa"]);
  const response = await send(context)(`${baseUrl(context)}/bank-account`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${await context.secret("PEY_API_KEY")}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      alias: "PagaQR",
      name,
      clabe,
      entity: entity === "Empresa" ? "BUSINESS" : "PERSON",
    }),
    signal: context.signal,
  });
  if (response.status === 400) {
    return {
      kind: "blocked",
      reason: "pey no aceptó los datos de la cuenta (respuesta 400).",
      next: "Revisa la CLABE y el nombre del titular con tu banco y vuelve a correr el asistente.",
    };
  }
  if (response.status !== 200 && response.status !== 201) return failure(response.status);
  const registered = await readJson(response);
  if (registered["clabe"] !== undefined && registered["clabe"] !== clabe) return differentClabe;
  const id = registered["id"];
  if (typeof id !== "string" || !id) return failure(response.status);
  return id;
}

export function createPeyStep(options: PeyStepOptions = {}): SetupStep {
  const sleep = options.sleep ?? wait;
  const now = options.now ?? Date.now;
  const selections = new WeakMap<SetupContext, string>();
  async function selected(context: SetupContext) {
    const previous = selections.get(context);
    if (previous) return previous;
    const clabe = await askClabe(context);
    if (clabe) selections.set(context, clabe);
    return clabe;
  }
  return {
    id: "pey",
    title: "Cuenta para cobrar con CoDi en pey",

    async inspect(context) {
      const id = context.recall(ACCOUNT_KEY);
      if (!id) return { kind: "pending", changes: ["Registrar tu cuenta CLABE en pey para cobrar con CoDi"] };
      const account = await readAccount(context, id);
      if (account.kind === "found") {
        const expected = await selected(context);
        if (!expected) return invalidClabe;
        if (account.clabe !== expected) return differentClabe;
      }
      return settle(context, id, account);
    },

    async apply(context) {
      let id = context.recall(ACCOUNT_KEY);
      let account: Account = id ? await readAccount(context, id) : { kind: "missing" };
      if (account.kind === "failed") return failure(account.status);
      const clabe = await selected(context);
      if (!clabe) return invalidClabe;
      if (!id || account.kind === "missing") {
        const registered = await register(context, clabe);
        if (typeof registered !== "string") return registered;
        id = registered;
        // Remembered before polling: a rerun reads this account instead of registering the CLABE again.
        context.remember(ACCOUNT_KEY, id);
        account = await readAccount(context, id);
      }
      const deadline = now() + POLL_LIMIT_MS;
      while (account.kind === "found" && account.status !== "ACTIVE" && now() < deadline) {
        if (account.clabe !== clabe) return differentClabe;
        await sleep(POLL_EVERY_MS, context.signal);
        account = await readAccount(context, id);
      }
      if (account.kind === "found" && account.clabe !== clabe) return differentClabe;
      if (account.kind === "found" && account.status === "ACTIVE" && !context.recall(KEY_ID_KEY)) {
        let keyId = (await context.ask(KEY_ID_QUESTION)).trim();
        // One retry that says why: a malformed id used to vanish and leave only a pending step.
        if (keyId && !KEY_ID_FORMAT.test(keyId)) {
          keyId = (
            await context.ask(
              `Eso no tiene el formato del identificador: son 26 letras y números, sin I, L, O ni U, y no es la llave. ${KEY_ID_QUESTION}`,
            )
          ).trim();
        }
        if (KEY_ID_FORMAT.test(keyId)) context.remember(KEY_ID_KEY, keyId.toUpperCase());
      }
      return settle(context, id, account);
    },
  };
}

export const peyStep: SetupStep = createPeyStep();
