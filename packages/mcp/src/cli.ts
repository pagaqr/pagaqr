#!/usr/bin/env node
import { argv, cwd, exit, stderr } from "node:process";
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createDiagnosticServer } from "./index.js";

async function start(): Promise<void> {
  const { values } = parseArgs({
    args: argv.slice(2),
    options: {
      project: { type: "string" },
      "webhook-url": { type: "string" },
      install: { type: "boolean" },
      "audit-log": { type: "boolean" },
    },
  });
  const server = createDiagnosticServer({
    projectDirectory: values.project ?? cwd(),
    install: values.install === true,
    auditLog: values["audit-log"] === true,
    ...(values["webhook-url"] === undefined ? {} : { webhookUrl: values["webhook-url"] }),
  });
  await server.connect(new StdioServerTransport());
}

void start().catch(() => {
  stderr.write("Invalid MCP launcher configuration.\n");
  exit(2);
});
