import { Server } from "@modelcontextprotocol/server";
import type { Tool } from "@modelcontextprotocol/server";
import { diagnoseInstallation } from "./diagnose.js";
import { canonicalWebhookUrl } from "./webhook.js";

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

function data(result: Record<string, unknown>) {
  return {
    structuredContent: result,
    content: [{ type: "text" as const, text: JSON.stringify(result) }],
  };
}

interface LaunchOptions {
  projectDirectory: string;
  webhookUrl?: string;
}

export function createDiagnosticServer(options: LaunchOptions): Server {
  const webhook = options.webhookUrl === undefined ? undefined : canonicalWebhookUrl(options.webhookUrl);
  if (options.webhookUrl !== undefined && webhook === undefined) throw new Error("Invalid webhook endpoint");
  const diagnose = diagnoseInstallation(options.projectDirectory);
  const server = new Server({ name: "pagaqr-mcp", version: "1.0.0" }, { capabilities: { tools: {} } });
  server.setRequestHandler("tools/list", () => {
    return { tools };
  });
  server.setRequestHandler("tools/call", ({ params }) => {
    if (Object.keys(params.arguments ?? {}).length > 0) {
      return { ...data({ error: "arguments_not_allowed" }), isError: true };
    }
    switch (params.name) {
      case "diagnose_installation":
        return data(diagnose());
      case "canonical_webhook_url":
        return data({ status: webhook ? "configured" : "not_configured", url: webhook ?? null });
      default:
        return { ...data({ error: "unknown_tool" }), isError: true };
    }
  });
  return server;
}
