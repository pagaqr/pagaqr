import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Ajv2020, ValidateFunction } from "ajv/dist/2020.js";

export const PEY_OPENAPI_REVISION = "2026-10-20";
export const PEY_OPENAPI_SHA256 = "568e0255f334cbf8e4830324b2301e7c0d37158d90cf3a7bb8d839dd0f345c5a";
const PINNED_ARTIFACT = new URL("../../fixtures/pey-openapi.json", import.meta.url);

export const PEY_OPERATIONS = [
  { method: "post", path: "/codi/qr" },
  { method: "post", path: "/codi/pn" },
  { method: "get", path: "/transaction/{id}" },
  { method: "get", path: "/transaction/codi/qr/{id}" },
  { method: "get", path: "/transaction/bank-account/{id}" },
  { method: "get", path: "/bank-account/{id}" },
] as const;

const SCHEMA_ID = "urn:pagaqr:pey:openapi:2026-10-20";
const require = createRequire(import.meta.url);

function object(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function escapePointer(segment: string): string {
  return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}

export type TransportCheck = { ok: true; raw: string } | { ok: false; issues: string[] };

function validate(raw: string, schema: ValidateFunction | undefined): TransportCheck {
  if (!schema) return { ok: false, issues: ["The selected operation has no JSON schema for that status"] };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, issues: ["The payload is not valid JSON"] };
  }
  if (schema(data)) return { ok: true, raw };
  return {
    ok: false,
    issues: (schema.errors ?? []).map((error) => `${error.instancePath || "/"} ${error.keyword}`),
  };
}

export function compilePeyOpenApi(bytes: Uint8Array, expectedSha256: string) {
  const actualSha256 = createHash("sha256").update(bytes).digest("hex");
  if (!/^[a-f0-9]{64}$/i.test(expectedSha256) || actualSha256 !== expectedSha256.toLowerCase()) {
    throw new Error("The OpenAPI SHA-256 does not match the pinned artifact");
  }
  const document = object(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  if (document["openapi"] !== "3.1.1" || object(document["info"])["version"] !== PEY_OPENAPI_REVISION) {
    throw new Error(`The OpenAPI revision must be ${PEY_OPENAPI_REVISION}, with dialect 3.1.1`);
  }
  const { Ajv2020: Ajv } = require("ajv/dist/2020.js") as { Ajv2020: typeof Ajv2020 };
  const addFormats = require("ajv-formats") as (validator: Ajv2020) => void;
  const ajv = new Ajv({ strict: false, allErrors: true, coerceTypes: false });
  addFormats(ajv);
  ajv.addSchema(document, SCHEMA_ID);

  const requests = new Map<string, ValidateFunction>();
  const responses = new Map<string, ValidateFunction>();
  const mediaPath = "/content/application~1json/schema";
  const schemaAt = (reference: string) => ajv.getSchema(`${SCHEMA_ID}#${reference}`);

  for (const { method, path } of PEY_OPERATIONS) {
    const key = `${method.toUpperCase()} ${path}`;
    const operation = object(object(object(document["paths"])[path])[method]);
    const base = `/paths/${escapePointer(path)}/${method}`;
    const request = schemaAt(`${base}/requestBody${mediaPath}`);
    if (request) requests.set(key, request);
    if (method === "post" && !request) throw new Error(`Missing request schema for ${key}`);
    let success = false;
    for (const status of Object.keys(object(operation["responses"]))) {
      const response = schemaAt(`${base}/responses/${escapePointer(status)}${mediaPath}`);
      if (!response) continue;
      responses.set(`${key} ${status}`, response);
      success ||= /^2\d\d$/.test(status);
    }
    if (!success) throw new Error(`Missing success response schema for ${key}`);
  }

  return {
    revision: PEY_OPENAPI_REVISION,
    sha256: actualSha256,
    responses: [...responses.keys()],
    validateRequest(method: string, path: string, raw: string): TransportCheck {
      return validate(raw, requests.get(`${method.toUpperCase()} ${path}`));
    },
    validateResponse(method: string, path: string, status: number, raw: string): TransportCheck {
      return validate(raw, responses.get(`${method.toUpperCase()} ${path} ${status}`));
    },
  };
}

export function loadPinnedPeyOpenApi() {
  return compilePeyOpenApi(readFileSync(PINNED_ARTIFACT), PEY_OPENAPI_SHA256);
}
