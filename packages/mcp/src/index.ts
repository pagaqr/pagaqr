import { readFileSync } from "node:fs";
import { Server } from "@modelcontextprotocol/server";
import type { Tool } from "@modelcontextprotocol/server";
import { bindInvocationLog } from "./invocation-log.js";
import { catalogue } from "./catalogue.js";
import { diagnoseInstallation, resolveProjectDirectory } from "./diagnose.js";
import { bindTemplate, TEMPLATE_DIRECTORY } from "./template.js";
import { canonicalWebhookUrl } from "./webhook.js";
import { SETUP_COMMAND, SETUP_NOTICE } from "./setup/notice.js";

const EMPTY_INPUT = { type: "object", properties: {}, additionalProperties: false } as const;
const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
const tools: Tool[] = [
  {
    name: "diagnose_installation",
    description: "Reporta la declaración y presencia local de los paquetes oficiales de PagaQR.",
    inputSchema: EMPTY_INPUT,
    annotations,
  },
  {
    name: "canonical_webhook_url",
    description: "Muestra el endpoint público del webhook que el operador configuró al iniciar.",
    inputSchema: EMPTY_INPUT,
    annotations,
  },
];

const captureTool: Tool = {
  name: "local_key_capture",
  description: SETUP_NOTICE + " Comando para la persona: " + SETUP_COMMAND,
  inputSchema: EMPTY_INPUT,
  annotations,
};

const catalogueTool: Tool = {
  name: "installation_catalog",
  description: "Lista las combinaciones publicadas y el perfil de preparación local.",
  inputSchema: EMPTY_INPUT,
  annotations,
};

const templateTool: Tool = {
  name: "apply_installation_template",
  description: "Genera el scaffold local del perfil indicado en un directorio nuevo de la tienda.",
  inputSchema: {
    type: "object",
    properties: { profile: { type: "string", enum: [catalogue.preview.profile] } },
    required: ["profile"],
    additionalProperties: false,
  },
  annotations: { ...annotations, readOnlyHint: false },
};

function data(result: Record<string, unknown>) {
  return {
    structuredContent: result,
    content: [{ type: "text" as const, text: JSON.stringify(result) }],
  };
}

interface LaunchOptions {
  projectDirectory: string;
  webhookUrl?: string;
  install?: boolean;
  auditLog?: boolean;
}

function packageVersion(): string {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    version?: string;
  };
  if (!manifest.version) throw new Error("Missing MCP package version");
  return manifest.version;
}

export function createDiagnosticServer(options: LaunchOptions): Server {
  const webhook = options.webhookUrl === undefined ? undefined : canonicalWebhookUrl(options.webhookUrl);
  if (options.webhookUrl !== undefined && webhook === undefined) throw new Error("Invalid webhook endpoint");
  const root = resolveProjectDirectory(options.projectDirectory);
  const diagnose = diagnoseInstallation(root);
  const installerEnabled = options.install === true;
  const applyTemplate = installerEnabled ? bindTemplate(root) : undefined;
  const log = options.auditLog === true ? bindInvocationLog(root) : undefined;
  const available = installerEnabled ? [...tools, captureTool, catalogueTool, templateTool] : tools;
  const server = new Server(
    { name: "pagaqr-mcp", version: packageVersion() },
    {
      capabilities: { tools: {} },
      instructions: SETUP_NOTICE + " Comando para la persona: " + SETUP_COMMAND,
    },
  );
  server.setRequestHandler("tools/list", () => {
    return { tools: available };
  });
  server.setRequestHandler("tools/call", ({ params }) => {
    const invoke = () => {
      if (applyTemplate && params.name === "apply_installation_template") {
        const args = params.arguments ?? {};
        if (Object.keys(args).length !== 1 || args["profile"] !== catalogue.preview.profile) {
          return { ...data({ error: "invalid_profile" }), isError: true };
        }
        const status = applyTemplate();
        if (status !== "prepared") return { ...data({ error: status }), isError: true };
        return data({
          status,
          directory: TEMPLATE_DIRECTORY,
          checkout: catalogue.preview.checkout,
          privacyNotice: catalogue.preview.privacyNotice,
        });
      }
      if (Object.keys(params.arguments ?? {}).length > 0) {
        return { ...data({ error: "arguments_not_allowed" }), isError: true };
      }
      if (installerEnabled && params.name === "installation_catalog") return data(catalogue);
      if (installerEnabled && params.name === "local_key_capture") {
        return data({
          status: "terminal_required",
          command: SETUP_COMMAND,
          instruction: SETUP_NOTICE + " La persona ejecuta el comando en la raíz de la tienda.",
        });
      }
      switch (params.name) {
        case "diagnose_installation":
          return data(diagnose());
        case "canonical_webhook_url":
          return data({ status: webhook ? "configured" : "not_configured", url: webhook ?? null });
        default:
          return { ...data({ error: "unknown_tool" }), isError: true };
      }
    };
    if (!options.auditLog) return invoke();
    const tool = available.some(({ name }) => name === params.name) ? params.name : "unknown";
    const recorded = log?.(tool, invoke);
    if (!recorded) return { ...data({ error: "audit_unavailable" }), isError: true };
    if (recorded.complete) return recorded.result;
    return {
      ...data({ ...recorded.result.structuredContent, audit: "completion_unavailable" }),
      ...("isError" in recorded.result && recorded.result.isError ? { isError: true } : {}),
    };
  });
  return server;
}
