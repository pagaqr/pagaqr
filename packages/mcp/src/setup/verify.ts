import { createHash } from "node:crypto";
import { diagnoseInstallation } from "../diagnose.js";
import type { SetupContext, SetupStep } from "./step.js";

interface Result {
  readonly passed: boolean;
  readonly results: readonly { readonly name: string; readonly ok: boolean }[];
}

export type VerifyDeployment = (
  origin: string,
  options: {
    fetcher: typeof globalThis.fetch;
    signal: AbortSignal;
    product?: { id: string; cents: number };
  },
) => Promise<Result>;

const VERIFIED = "verificar.deployment";

function verificationId(context: SetupContext, origin: string) {
  return createHash("sha256")
    .update(JSON.stringify([origin, context.environment, context.recall("vercel.redeployId")]))
    .digest("hex");
}

const alreadyVerified = {
  kind: "done",
  summary: "Este despliegue de la tienda ya pasó las comprobaciones.",
} as const;

export function verifyStep(check: VerifyDeployment, diagnose = diagnoseInstallation): SetupStep {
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
      if (origin && context.recall(VERIFIED) === verificationId(context, origin))
        return Promise.resolve(alreadyVerified);
      return Promise.resolve({
        kind: "pending",
        changes: [
          "Comprobar la tienda pública con el verificador de despliegue. La comprobación crea un pedido de diagnóstico y no lo cobra.",
        ],
      });
    },
    async apply(context) {
      const origin = context.provided().get("PAGAQR_STORE_ORIGIN")?.value;
      const mode = context.environment === "test";
      if (!origin) throw new Error("Store origin is missing");
      const id = verificationId(context, origin);
      if (context.recall(VERIFIED) === id) return alreadyVerified;
      const result = await check(origin, {
        fetcher: context.fetch,
        signal: context.signal,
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
