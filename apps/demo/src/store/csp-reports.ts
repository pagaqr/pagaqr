import { readJsonBody } from "pagaqr/fetch";
import { operationalEntry, writeDemoTelemetry } from "../pagaqr/telemetry";

const TYPES = new Set(["application/csp-report", "application/reports+json"]);
const DIRECTIVES = new Set([
  "base-uri",
  "connect-src",
  "default-src",
  "font-src",
  "form-action",
  "frame-ancestors",
  "img-src",
  "object-src",
  "script-src",
  "script-src-attr",
  "script-src-elem",
  "style-src",
  "style-src-attr",
  "style-src-elem",
  "worker-src",
]);

const record = (value: unknown) =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

/** A report is untrusted telemetry. Limit bytes and emit only a known directive and report kind. */
export async function receiveCspReport(request: Request, log?: (line: string) => void) {
  const respond = (status: number) =>
    new Response(null, {
      status,
      headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  const type = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  if (!TYPES.has(type)) return respond(415);
  const result = await readJsonBody(request, 8_192);
  if (!result.ok) return respond(result.reason === "too_large" ? 413 : 400);
  const value: unknown = result.value;
  const items: readonly unknown[] = Array.isArray(value) ? value : [value];
  if (items.length > 10) return respond(400);
  const directives = new Set<string>();
  for (const item of items) {
    const event = record(item);
    const legacy = record(event?.["csp-report"]);
    const body = event?.["type"] === "csp-violation" ? record(event["body"]) : undefined;
    const name = legacy?.["effective-directive"] ?? body?.["effectiveDirective"];
    if (typeof name === "string" && DIRECTIVES.has(name)) directives.add(name);
  }
  if (directives.size > 0) {
    const entry = operationalEntry("csp_violation", "csp", { directives: [...directives].sort() });
    if (log) log(JSON.stringify(entry));
    else writeDemoTelemetry(entry);
  }
  return respond(204);
}
