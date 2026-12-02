import type { LoggerPort } from "./outbound.js";

/** The logger used by application operations can report an error without its payload. */
export interface DiagnosticLoggerPort extends LoggerPort {
  error(cause: unknown): void;
}
