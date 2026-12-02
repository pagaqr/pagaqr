import { captureRoot, saveLocalSecret } from "./capture-store.js";
import type { SaveStatus, SecretVariable } from "./capture-store.js";
import { readMasked } from "./masked-terminal.js";
import type { MaskedTerminal } from "./masked-terminal.js";

export type CaptureStatus = SaveStatus | "cancelled" | "terminal_required";

export async function captureLocal(options: {
  project: string;
  variable: SecretVariable;
  terminal: MaskedTerminal;
  prompt: () => void;
}): Promise<CaptureStatus> {
  if (!options.terminal.isTTY) return "terminal_required";
  const root = captureRoot(options.project);
  if (!root) return "blocked";
  const value = await readMasked(options.terminal, options.prompt);
  if (!value) return "cancelled";
  try {
    return saveLocalSecret(root, options.variable, value);
  } finally {
    value.fill(0);
  }
}
