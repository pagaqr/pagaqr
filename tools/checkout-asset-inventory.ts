import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";

interface CapturedCheckout {
  readonly page: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly html: string;
}

interface ScriptIdentity {
  readonly resource: string;
  readonly integrity: string | undefined;
}

interface ApprovedScript extends ScriptIdentity {
  readonly purpose: string;
  readonly owner: string;
  readonly change: string;
}

interface ApprovedCheckout extends Omit<CapturedCheckout, "html"> {
  readonly scripts: readonly ApprovedScript[];
  readonly htmlSha256: string;
}

function scriptIdentities(html: string, page: string): ScriptIdentity[] | undefined {
  const records: ScriptIdentity[] = [];
  const nodes: DefaultTreeAdapterTypes.ChildNode[] = [...parse(html).childNodes];
  for (const node of nodes) {
    if (!("tagName" in node)) continue;
    if (node.tagName === "base" && node.attrs.some(({ name }) => name === "href")) return undefined;
    nodes.push(...node.childNodes);
    if (node.tagName !== "script") continue;
    const attrs = new Map(node.attrs.map(({ name, value }) => [name, value]));
    const src = attrs.get("src");
    if (src === undefined) {
      const body = node.childNodes.map((child) => ("value" in child ? child.value : "")).join("");
      records.push({
        resource: "inline",
        integrity: "sha256-" + createHash("sha256").update(body).digest("base64"),
      });
    } else {
      records.push({ resource: new URL(src, page).href, integrity: attrs.get("integrity") });
    }
  }
  return records;
}

function identityKey({ resource, integrity }: ScriptIdentity): string {
  return JSON.stringify([resource, integrity]);
}

const shaDigestLengths = { sha256: 32, sha384: 48, sha512: 64 } as const;

function validIntegrity(integrity: string | undefined): boolean {
  return (integrity?.trim() ?? "").split(/\s+/).every((item) => {
    const match = /^(sha256|sha384|sha512)-([A-Za-z0-9+/]+={0,2})$/.exec(item);
    if (!match) return false;
    const bytes = Buffer.from(match[2] ?? "", "base64");
    return (
      bytes.length === shaDigestLengths[match[1] as keyof typeof shaDigestLengths] &&
      bytes.toString("base64") === match[2]
    );
  });
}

export function checkCheckoutAssets(response: CapturedCheckout, approved: ApprovedCheckout): string[] {
  if (response.page !== approved.page) return ["page_outside_inventory"];
  const findings: string[] = [];
  const invalidPermission = approved.scripts.some(
    (entry) =>
      !validIntegrity(entry.integrity) ||
      [entry.owner, entry.purpose, entry.change].some((value) => !value.trim()),
  );
  if (invalidPermission) findings.push("script_authorization_missing");
  const reviewed = approved.scripts.map(identityKey).sort();
  const scripts = scriptIdentities(response.html, response.page);
  if (!scripts) return ["unsupported_base_url"];
  const observed = scripts.map(identityKey).sort();
  if (observed.length !== reviewed.length || !observed.every((item, index) => item === reviewed[index])) {
    findings.push("script_inventory_mismatch");
  }
  if (createHash("sha256").update(response.html).digest("hex") !== approved.htmlSha256) {
    findings.push("content_changed");
  }
  if (Object.keys(approved.headers).some((key) => response.headers[key] !== approved.headers[key])) {
    findings.push("headers_changed");
  }
  return findings;
}

export async function monitorCheckoutAssets(
  approved: ApprovedCheckout,
  fetchPage: typeof fetch,
): Promise<string[]> {
  const page = new URL(approved.page);
  if (page.protocol !== "https:" || page.username || page.password || page.search || page.hash) {
    throw new Error("Expected a public HTTPS checkout URL");
  }
  if (!Object.hasOwn(approved.headers, "content-security-policy")) {
    throw new Error("Expected an approved content security policy");
  }
  const response = await fetchPage(page, {
    method: "GET",
    credentials: "omit",
    redirect: "error",
    headers: { accept: "text/html" },
    signal: AbortSignal.timeout(15_000),
  });
  if (
    !response.ok ||
    !/^text\/html(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "") ||
    !response.body
  ) {
    await response.body?.cancel();
    throw new Error("Expected a successful HTML checkout response");
  }
  const reader: ReadableStreamDefaultReader<unknown> = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) throw new Error("Expected byte chunks from the checkout");
      size += value.byteLength;
      if (size > 1024 * 1024) {
        await reader.cancel();
        throw new Error("Checkout response exceeds the monitoring limit");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const html = Buffer.concat(chunks).toString("utf8");
  return checkCheckoutAssets(
    { page: approved.page, headers: Object.fromEntries(response.headers.entries()), html },
    approved,
  );
}

async function main(first: string | undefined, second: string | undefined): Promise<void> {
  if (first === "exercise") {
    const page = "https://checkout.example.test";
    const html = "<main>Pedido de prueba</main>";
    const headers = { "content-security-policy": "default-src 'self'" };
    const approved = {
      page,
      headers,
      scripts: [],
      htmlSha256: createHash("sha256").update(html).digest("hex"),
    };
    const findings = checkCheckoutAssets({ page, html, headers: {} }, approved);
    console.log(JSON.stringify({ findings, synthetic: true }));
    process.exitCode = findings.includes("headers_changed") ? 1 : 2;
    return;
  }
  if (!first || !second) throw new Error("Missing inputs");
  const approved = JSON.parse(readFileSync(first === "monitor" ? second : first, "utf8")) as ApprovedCheckout;
  const findings =
    first === "monitor"
      ? await monitorCheckoutAssets(approved, fetch)
      : checkCheckoutAssets(JSON.parse(readFileSync(second, "utf8")) as CapturedCheckout, approved);
  console.log(JSON.stringify({ observedAt: new Date().toISOString(), findings }));
  process.exitCode = findings.length > 0 ? 1 : 0;
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  void main(process.argv[2], process.argv[3]).catch(() => {
    console.error("Could not compare the approved inventory and captured checkout response");
    process.exitCode = 2;
  });
}
