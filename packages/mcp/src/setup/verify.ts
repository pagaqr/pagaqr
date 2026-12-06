import { createHash } from "node:crypto";
import { diagnoseInstallation } from "../diagnose.js";
import type { SetupContext, SetupStep } from "./step.js";
import type { SetupMemory } from "./run.js";

interface Result {
  readonly passed: boolean;
  readonly results: readonly { readonly name: string; readonly ok: boolean }[];
}

interface DiagnosticOrder {
  readonly id: string;
  readonly cookie: string;
  readonly cookieVerified: boolean;
}

interface DiagnosticAttempt {
  readonly key: string;
  readonly cookie: string;
}

export type VerifyDeployment = (
  origin: string,
  options: {
    fetcher: typeof globalThis.fetch;
    signal: AbortSignal;
    product?: { id: string; cents: number };
    diagnosticOrder?: {
      read(): DiagnosticOrder | undefined;
      attempt(create: () => DiagnosticAttempt): DiagnosticAttempt;
      save(order: DiagnosticOrder): void;
    };
  },
) => Promise<Result>;

const VERIFIED = "verificar.deployment";
const CHECKPOINT = "verificar.order";
type Checkpoint = { complete?: true; order?: DiagnosticOrder; attempt?: DiagnosticAttempt };

function verificationId(context: SetupContext, origin: string) {
  return createHash("sha256")
    .update(JSON.stringify([origin, context.environment, context.recall("vercel.redeployId")]))
    .digest("hex");
}

const alreadyVerified = {
  kind: "done",
  summary: "Este despliegue de la tienda ya pasó las comprobaciones.",
} as const;

export function verifyStep(
  check: VerifyDeployment,
  diagnose = diagnoseInstallation,
  privateFile?: SetupMemory,
): SetupStep {
  let local: ReadonlyMap<string, string> = new Map();
  const memory = privateFile ?? {
    read: () => local,
    save: (facts: ReadonlyMap<string, string>) => {
      local = facts;
    },
  };
  function checkpoint(scope: string): Readonly<Checkpoint> {
    const data = memory.read().get(CHECKPOINT);
    if (!data) return {};
    const value: unknown = JSON.parse(data);
    if (!value || typeof value !== "object" || !("scope" in value) || value.scope !== scope) return {};
    if ("complete" in value && value.complete === true) return { complete: true };
    const attempt = "attempt" in value ? value.attempt : undefined;
    if (
      attempt &&
      typeof attempt === "object" &&
      "key" in attempt &&
      typeof attempt.key === "string" &&
      /^[A-Za-z0-9_-]{43}$/.test(attempt.key) &&
      "cookie" in attempt &&
      typeof attempt.cookie === "string" &&
      /^(?:__Host-)?pagaqr_buyer=[A-Za-z0-9_-]{22}$/.test(attempt.cookie)
    )
      return { attempt: { key: attempt.key, cookie: attempt.cookie } };
    const order = "order" in value ? value.order : undefined;
    if (
      order &&
      typeof order === "object" &&
      "id" in order &&
      typeof order.id === "string" &&
      /^[A-Za-z0-9_-]{1,128}$/.test(order.id) &&
      "cookie" in order &&
      typeof order.cookie === "string" &&
      /^[^\r\n;=]+=[^\r\n;]+$/.test(order.cookie) &&
      "cookieVerified" in order &&
      typeof order.cookieVerified === "boolean"
    )
      return { order: { id: order.id, cookie: order.cookie, cookieVerified: order.cookieVerified } };
    throw new Error("Invalid diagnostic order checkpoint");
  }

  function saveCheckpoint(scope: string, result: Checkpoint) {
    const facts = new Map(memory.read());
    facts.set(CHECKPOINT, JSON.stringify({ scope, ...result }));
    memory.save(facts);
  }

  function isVerified(context: SetupContext, scope: string) {
    return context.recall(VERIFIED) === scope || checkpoint(scope).complete === true;
  }

  return {
    id: "verificar",
    title: "Comprobar la tienda publicada",
    inspect(context) {
      const report = diagnose(context.projectDir)();
      const installed = ["pagaqr", "@pagaqr/postgres", "@pagaqr/checkout-react", "@pagaqr/check"].every(
        (name) => report.packages.some((item) => item.name === name && item.installed === "present"),
      );
      if (report.project !== "found" || !installed)
        return Promise.resolve({
          kind: "blocked",
          reason: "Faltan paquetes de PagaQR en la tienda local.",
          next: "Instala las dependencias de la plantilla y vuelve a ejecutar el instalador desde su carpeta.",
        });
      const origin = context.provided().get("PAGAQR_STORE_ORIGIN")?.value;
      if (origin && isVerified(context, verificationId(context, origin)))
        return Promise.resolve(alreadyVerified);
      return Promise.resolve({
        kind: "pending",
        changes: ["Comprobar la tienda pública. Se crea o reutiliza un pedido de diagnóstico sin cobrarlo."],
      });
    },
    async apply(context) {
      const origin = context.provided().get("PAGAQR_STORE_ORIGIN")?.value;
      const mode = context.environment === "test";
      if (!origin) throw new Error("Store origin is missing");
      const id = verificationId(context, origin);
      if (isVerified(context, id)) return alreadyVerified;
      const result = await check(origin, {
        fetcher: context.fetch,
        signal: context.signal,
        diagnosticOrder: {
          read: () => checkpoint(id).order,
          attempt: (create) => {
            const saved = checkpoint(id).attempt;
            if (saved) return saved;
            const attempt = create();
            saveCheckpoint(id, { attempt });
            return attempt;
          },
          save: (order) => saveCheckpoint(id, { order }),
        },
        ...(mode ? { product: { id: "prueba-de-cobro", cents: 1 } } : {}),
      });
      if (!result.passed || result.results.length === 0)
        return {
          kind: "blocked",
          reason:
            "Fallaron las comprobaciones de la tienda publicada: " +
            result.results
              .filter((item) => !item.ok)
              .map((item) => item.name)
              .join(", "),
          next: "Espera a que Production termine de desplegar. Revisa la configuración y vuelve a ejecutar el instalador.",
        };
      saveCheckpoint(id, { complete: true });
      context.remember(VERIFIED, id);
      if (mode) {
        const wantsTest = await context.ask("¿Quieres comprobar un pago de un centavo con tu banco?", [
          "sí",
          "ahora no",
        ]);
        if (wantsTest === "sí") {
          const paid = await context.ask(
            "Abre " +
              origin +
              " en tu navegador. Agrega una unidad de Prueba de cobro, crea el pedido y paga $0.01 por CoDi una sola vez. ¿Tu pedido aparece como Pagado?",
            ["sí", "sigue pendiente"],
          );
          if (paid !== "sí")
            return {
              kind: "blocked",
              reason: "El cobro de prueba sigue pendiente de confirmación.",
              next: "Conserva la pestaña del pedido y espera la conciliación antes de intentar otro pago.",
            };
          return { kind: "done", summary: "La tienda pasó el verificador y confirmaste el cobro de prueba." };
        }
      }
      return {
        kind: "done",
        summary: "La tienda pasó las " + String(result.results.length) + " comprobaciones de despliegue.",
      };
    },
  };
}
