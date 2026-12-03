import {
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  lstatSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import type { Stats } from "node:fs";
import { join } from "node:path";
import { catalogue, usesCatalogue } from "./catalogue.js";
import { readProjectManifest } from "./diagnose.js";

export const TEMPLATE_DIRECTORY = "pagaqr-installation";
type TemplateStatus = "prepared" | "conflict" | "dependency_outside_catalogue" | "unavailable";

const files: Readonly<Record<string, string>> = {
  "payment-routes.ts": `import { createPagaqr } from "pagaqr/app";
import type { CreatePagaqrDeps } from "pagaqr/app";
import { createFetchRoutes, createNoticeRoute } from "pagaqr/fetch";
import type { FetchRoutesOptions } from "pagaqr/fetch";

export async function mountPaymentRoutes(deps: CreatePagaqrDeps, options: FetchRoutesOptions) {
  const sdk = await createPagaqr(deps);
  const routes = createFetchRoutes(sdk, options);
  return { ...routes, notice: createNoticeRoute(sdk) };
}
`,
  "checkout-mount.tsx": `"use client";

import type { ComponentType } from "react";

export function createCheckoutMount<Props extends object>(Checkout: ComponentType<Props>) {
  return function CheckoutMount(props: Props) {
    return <Checkout {...props} />;
  };
}
`,
  "README.md": `# Preparación local para Next App Router y PostgreSQL

Este scaffold deja listos el montaje de rutas Fetch y el punto de enlace
del checkout. \`compatibility.json\` muestra los pins del perfil de trabajo.

- \`payment-routes.ts\` se usa en servidor. Pasa las dependencias y
  autorización de la tienda a \`mountPaymentRoutes\`.
- Conecta \`charge\` y \`notice\` como POST. Conecta \`status\` y \`qr\` como GET
  y pasa el identificador de pedido que obtiene el router.
- \`checkout-mount.tsx\` acepta el componente de checkout cuando se entregue.
- \`.env.example\` enumera las variables. Conserva \`.env.local\` ignorado
  para desarrollo y captura sus valores desde la terminal humana.

El checkout real y la combinación npm quedan pendientes de su entrega
y validación. Revisa las versiones publicadas antes de instalar paquetes.
`,
  ".env.example": "PEY_API_KEY=\nPEY_WEBHOOK_SECRET=\n",
  "compatibility.json": JSON.stringify(catalogue.preview, null, 2) + "\n",
};

function currentDirectory(path: string): Stats | undefined {
  const stat = lstatSync(path);
  return stat.isDirectory() && realpathSync(path) === path ? stat : undefined;
}

function sameIdentity(current: Stats, original: Stats): boolean {
  return current.dev === original.dev && current.ino === original.ino;
}

function sameDirectory(path: string, original: Stats): boolean {
  const current = currentDirectory(path);
  return current !== undefined && sameIdentity(current, original);
}

function writeTemplate(root: string): TemplateStatus {
  const project = readProjectManifest(root);
  if (project.status !== "found") return "unavailable";
  if (!usesCatalogue(project.manifest)) return "dependency_outside_catalogue";
  const directory = join(root, TEMPLATE_DIRECTORY);
  try {
    mkdirSync(directory, { mode: 0o700 });
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "EEXIST" ? "conflict" : "unavailable";
  }
  const original = currentDirectory(directory);
  if (!original) return "unavailable";
  const owned: { path: string; identity: Stats }[] = [];
  try {
    for (const [name, contents] of Object.entries(files)) {
      if (!sameDirectory(directory, original)) return "unavailable";
      const output = join(directory, name);
      const fd = openSync(output, "wx", 0o600);
      try {
        owned.push({ path: output, identity: fstatSync(fd) });
        writeFileSync(fd, contents);
      } finally {
        closeSync(fd);
      }
    }
    return "prepared";
  } catch {
    for (const { path, identity } of owned) {
      if (!sameDirectory(directory, original)) return "unavailable";
      const current = lstatSync(path, { throwIfNoEntry: false });
      if (current && sameIdentity(current, identity)) unlinkSync(path);
    }
    if (sameDirectory(directory, original)) rmdirSync(directory);
    return "unavailable";
  }
}

export function bindTemplate(root: string | undefined): () => TemplateStatus {
  if (root === undefined) return () => "unavailable";
  try {
    const identity = currentDirectory(root);
    if (!identity) return () => "unavailable";
    return () => {
      try {
        return sameDirectory(root, identity) ? writeTemplate(root) : "unavailable";
      } catch {
        return "unavailable";
      }
    };
  } catch {
    return () => "unavailable";
  }
}
