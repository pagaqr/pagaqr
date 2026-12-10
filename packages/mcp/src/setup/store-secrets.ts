import { randomBytes } from "node:crypto";
import type { SetupContext, SetupStep } from "./step.js";
import type { SetupMemory } from "./run.js";

const SECRETS = ["PAGAQR_PHONE_KEY_SECRET", "CRON_SECRET"];
const PUBLIC_FIELDS = {
  PAGAQR_MERCHANT_NAME: "Nombre comercial que verá el comprador",
  PAGAQR_DELIVERY_TERMS:
    "Cómo y cuándo entregas, en una línea de hasta 500 caracteres. El comprador lo acepta antes de pagar",
  PAGAQR_PRIVACY_CONTROLLER: "Nombre del responsable del aviso de privacidad",
  PAGAQR_PRIVACY_ADDRESS: "Domicilio del responsable del aviso. Se publica en la tienda",
  PAGAQR_PRIVACY_CONTACT:
    "Correo donde atiendes a tus clientes: aclaraciones de pedidos y derechos de privacidad. Se publica en la tienda",
  PAGAQR_PRIVACY_NOTICE_VERSION: "Versión del aviso, por ejemplo aviso-1",
  PAGAQR_PRIVACY_NOTICE_TEXT: "Texto de tu aviso de privacidad (pégalo en una línea)",
} as const;

export function storeSecretsStep(privateFile: SetupMemory): SetupStep {
  function publish(context: SetupContext, fields: ReadonlyMap<string, string>) {
    for (const name of [...SECRETS, ...Object.keys(PUBLIC_FIELDS)]) {
      const value = fields.get(name);
      if (value) context.provide(name, { value, sensitive: SECRETS.includes(name) });
    }
    return {
      kind: "done",
      summary: "Las llaves de la tienda y la configuración pública están listas.",
    } as const;
  }
  return {
    id: "store-secrets",
    title: "Configurar las llaves y el aviso de la tienda",
    inspect(context) {
      const fields = privateFile.read();
      const ready =
        SECRETS.every((key) => /^[0-9a-f]{64}$/.test(fields.get(key) ?? "")) &&
        Object.keys(PUBLIC_FIELDS).every((key) => Boolean(fields.get(key)));
      return Promise.resolve(
        ready
          ? publish(context, fields)
          : {
              kind: "pending",
              changes: [
                "Generar las llaves propias de la tienda y guardarlas en un archivo local privado que Git ignora.",
                "Registrar el nombre de la tienda y los datos públicos de su aviso de privacidad.",
              ],
            },
      );
    },
    async apply(context) {
      const fields = new Map(privateFile.read());
      for (const name of SECRETS) {
        const value = fields.get(name);
        if (value === undefined) fields.set(name, randomBytes(32).toString("hex"));
        else if (!/^[0-9a-f]{64}$/.test(value)) throw new Error("Invalid local store key");
      }
      for (const [name, prompt] of Object.entries(PUBLIC_FIELDS)) {
        if (fields.get(name)) continue;
        const value = (await context.ask(prompt)).trim();
        if (
          !value ||
          (name === "PAGAQR_PRIVACY_NOTICE_VERSION" && !/^[A-Za-z0-9_.-]{1,64}$/.test(value)) ||
          (name === "PAGAQR_MERCHANT_NAME" && value.length > 120) ||
          (name === "PAGAQR_DELIVERY_TERMS" && value.length > 500)
        )
          return {
            kind: "blocked",
            reason: "Un dato de la tienda falta o tiene formato inválido.",
            next: "Revisa los datos del aviso y vuelve a ejecutar el instalador.",
          };
        fields.set(name, value);
      }
      privateFile.save(fields);
      return publish(context, fields);
    },
  };
}
