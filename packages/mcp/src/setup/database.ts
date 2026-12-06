import { createHash, randomBytes } from "node:crypto";
import type { SetupContext, SetupStep } from "./step.js";
import type { SetupMemory } from "./run.js";

export interface DatabaseSetup {
  ready(applicationUrl: string): Promise<boolean>;
  prepare(ownerUrl: string, applicationUrl: string): Promise<void>;
}

function ownerAddress(value: string): URL {
  const url = new URL(value);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.username ||
    !url.password ||
    !url.hostname ||
    url.hostname.includes("-pooler.") ||
    url.pathname.length < 2 ||
    url.hash ||
    url.searchParams.get("sslmode") !== "verify-full" ||
    [...url.searchParams.keys()].some(
      (key) => !["sslmode", "channel_binding"].includes(key) || url.searchParams.getAll(key).length !== 1,
    )
  )
    throw new Error("Use a direct PostgreSQL owner URL with verified TLS");
  return url;
}

export function databaseStep(database: DatabaseSetup, privateFile: SetupMemory): SetupStep {
  async function addresses(context: SetupContext, create: boolean) {
    const owner = ownerAddress(await context.secret("DATABASE_OWNER_URL"));
    const identity = createHash("sha256")
      .update(owner.host + owner.pathname)
      .digest("hex")
      .slice(0, 20);
    const role = "pagaqr_app_" + identity;
    const key = "database." + role;
    const secrets = new Map(privateFile.read());
    let password = secrets.get(key);
    if (password === undefined && create) {
      password = randomBytes(32).toString("hex");
      secrets.set(key, password);
      privateFile.save(secrets);
    }
    if (password === undefined) return undefined;
    if (!/^[0-9a-f]{64}$/.test(password)) throw new Error("Invalid application credential");
    const application = new URL(owner);
    application.username = role;
    application.password = password;
    return { owner: owner.href, application: application.href };
  }

  function available(context: SetupContext, application: string) {
    context.provide("DATABASE_URL", { value: application, sensitive: true });
    return { kind: "done", summary: "La base está lista con un rol limitado para la tienda." } as const;
  }

  const blocked = {
    kind: "blocked",
    reason: "No se pudo preparar la base con un rol de aplicación verificado.",
    next: "Comprueba que la URL del dueño sea la conexión directa de PostgreSQL. Usa sslmode=verify-full y verifica los permisos del dueño.",
  } as const;
  return {
    id: "database",
    title: "Preparar la base de datos",
    async inspect(context) {
      try {
        const urls = await addresses(context, false);
        if (urls && (await database.ready(urls.application))) return available(context, urls.application);
        return {
          kind: "pending",
          changes: ["Crear o reutilizar el rol de aplicación y preparar el esquema de PagaQR y la tienda."],
        };
      } catch {
        return blocked;
      }
    },
    async apply(context) {
      try {
        const urls = await addresses(context, true);
        if (!urls) return blocked;
        if (!(await database.ready(urls.application))) await database.prepare(urls.owner, urls.application);
        if (!(await database.ready(urls.application))) return blocked;
        return available(context, urls.application);
      } catch {
        return blocked;
      }
    },
  };
}
