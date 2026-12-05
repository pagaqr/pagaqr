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

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  try {
    const [, , baseline, capture] = process.argv;
    if (!baseline || !capture) throw new Error("Missing inputs");
    const approved = JSON.parse(readFileSync(baseline, "utf8")) as ApprovedCheckout;
    const response = JSON.parse(readFileSync(capture, "utf8")) as CapturedCheckout;
    const findings = checkCheckoutAssets(response, approved);
    console.log(JSON.stringify({ observedAt: new Date().toISOString(), findings }));
    process.exitCode = findings.length > 0 ? 1 : 0;
  } catch {
    console.error("Could not compare the approved inventory and captured checkout response");
    process.exitCode = 2;
  }
}
