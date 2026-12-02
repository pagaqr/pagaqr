#!/usr/bin/env node
import { argv, cwd, exit, stderr, stdin, stdout } from "node:process";
import { captureLocal } from "./capture-local.js";
import type { CaptureStatus } from "./capture-local.js";

const messages: Record<CaptureStatus, string> = {
  saved: "Guardado en .env.local para desarrollo.\n",
  blocked: "Captura local rechazada. Verifica Git y el destino .env.local.\n",
  exists: "La variable ya está declarada en .env.local.\n",
  cancelled: "Captura local cancelada.\n",
  terminal_required: "Abre una terminal local interactiva para capturar.\n",
};

async function start(): Promise<void> {
  const args = argv.slice(2);
  const webhook = args.length === 1 && args[0] === "--webhook";
  if (args.length !== 0 && !webhook) throw new Error("Invalid capture flags");
  const result = await captureLocal({
    project: cwd(),
    variable: webhook ? "PEY_WEBHOOK_SECRET" : "PEY_API_KEY",
    terminal: stdin,
    prompt: () => {
      stderr.write("Escribe el valor local (entrada oculta) y pulsa Enter: ");
    },
  });
  if (result === "saved") stdout.write(messages.saved);
  else {
    stderr.write(messages[result]);
    exit(2);
  }
}

void start().catch(() => {
  stderr.write("Captura local rechazada. Usa el comando sin valores en argumentos.\n");
  exit(2);
});
