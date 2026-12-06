import type { SecretName } from "./step.js";

export const SECRET_NAMES: readonly SecretName[] = ["PEY_API_KEY", "VERCEL_TOKEN", "DATABASE_OWNER_URL"];

export interface SetupInvocation {
  readonly stdinTTY: boolean;
  readonly stdoutTTY: boolean;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string | undefined>>;
}

export function setupRefusal(input: SetupInvocation): string | undefined {
  if (!input.stdinTTY || !input.stdoutTTY) return "Abre una terminal local interactiva para instalar PagaQR.";
  if (input.args.length > 1 || input.args.some((arg) => arg !== "--revisar"))
    return "Usa pagaqr-setup sin argumentos o con --revisar. Escribe las credenciales solo en la entrada oculta.";
  for (const [key, value] of Object.entries(input.env)) {
    const name = key.toUpperCase();
    if (name === "CI" && value) return "PagaQR se instala en tu terminal local, fuera de CI.";
    if (SECRET_NAMES.some((secret) => secret === name) && value !== undefined)
      return "Quita las credenciales del entorno y vuelve a abrir el instalador.";
    if (name === "NODE_TLS_REJECT_UNAUTHORIZED" && value === "0")
      return "Habilita la verificación TLS antes de abrir el instalador.";
  }
  return undefined;
}
