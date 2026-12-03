import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "@playwright/test";
import type { BrowserContext, Page, Request, Response } from "@playwright/test";
import type { Sentinels } from "./environment.js";

interface Violation {
  readonly directive: string;
  readonly blocked: string;
}

export async function observePolicy(context: BrowserContext) {
  const violations: Violation[] = [];
  const documents: string[] = [];
  const errors: string[] = [];
  const failed: string[] = [];
  await context.exposeBinding("reportPolicyViolation", (_source, violation: Violation) => {
    violations.push(violation);
  });
  await context.addInitScript(() => {
    const probe = window as Window & { reportPolicyViolation?: (event: Violation) => Promise<void> };
    document.addEventListener("securitypolicyviolation", (event) => {
      void probe.reportPolicyViolation?.({ directive: event.effectiveDirective, blocked: event.blockedURI });
    });
  });
  context.on("response", (response) => {
    if (response.request().resourceType() === "document" && response.ok())
      documents.push(response.headers()["content-security-policy"] ?? "");
  });
  context.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  context.on("requestfailed", (request) => failed.push(request.failure()?.errorText ?? "unknown"));
  return {
    violations,
    assertClean() {
      expect(violations, "enforced CSP violations").toEqual([]);
      expect(documents.length, "observed HTML documents").toBeGreaterThan(0);
      for (const policy of documents) {
        const scripts = policy.split(";").find((part) => part.trimStart().startsWith("script-src "));
        expect(scripts).toMatch(/'nonce-[^']+'/);
        expect(scripts).not.toContain("'unsafe-inline'");
      }
    },
    diagnostics: () => ({ consoleErrors: errors.length, failedRequests: failed.length }),
  };
}

function needles(value: string) {
  const bytes = Buffer.from(value);
  return [
    ...new Set([value, encodeURIComponent(value), bytes.toString("base64"), bytes.toString("base64url")]),
  ];
}

/** Scans bytes and only returns labels. A failed assertion never prints a sentinel's value. */
export function privacyInventory(values: Sentinels) {
  const candidates = Object.entries(values).map(([name, value]) => [name, needles(value)] as const);
  const findings = new Set<string>();
  let responses = 0;
  let documents = 0;
  let phoneRequests = 0;
  let redirectBodies = 0;
  const inspect = (surface: string, data: Buffer | string, allowPhone = false) => {
    const bytes = typeof data === "string" ? Buffer.from(data) : data;
    for (const [label, patterns] of candidates) {
      if (allowPhone && label === "phone") continue;
      if (patterns.some((pattern) => bytes.includes(pattern))) findings.add(`${surface}: ${label}`);
    }
  };
  const request = async (item: Request) => {
    inspect("request metadata", JSON.stringify([item.url(), await item.allHeaders()]));

    const purpose = item.method() === "POST" && new URL(item.url()).pathname === "/api/pagaqr/charge";
    const body = item.postDataBuffer();
    if (!body) return;
    const allowed =
      purpose &&
      body.includes(values.phone) &&
      (JSON.parse(body.toString("utf8")) as { phone?: unknown }).phone === values.phone;
    if (allowed) phoneRequests++;
    inspect("request body", body, allowed);
  };
  return {
    async watch(context: BrowserContext) {
      const redirectReads: Promise<void>[] = [];
      const observeRedirect = (reply: Response) => {
        // Chromium follows a fulfilled redirect without invoking context.route again.
        if (!reply.request().redirectedFrom()) return;
        const capture = async () => {
          inspect("redirect metadata", JSON.stringify([reply.url(), await reply.headersArray()]));
          if (reply.request().method() === "HEAD" || [204, 205, 304].includes(reply.status())) return;
          if (reply.status() >= 300 && reply.status() < 400 && reply.headers()["location"]) return;
          inspect("redirect response body", await reply.body());
          redirectBodies++;
        };
        redirectReads.push(
          capture().catch(() => {
            findings.add("redirect response capture failed");
          }),
        );
      };
      context.on("response", observeRedirect);
      // Read the actual Next response before Chromium can discard its body on a document navigation.
      await context.route("**/*", async (route) => {
        const incoming = route.request();
        try {
          await request(incoming);
          const reply = await route.fetch({ maxRedirects: 0 });
          responses++;
          const document = incoming.resourceType() === "document";
          if (document) documents++;
          inspect("response metadata", JSON.stringify([reply.url(), reply.headersArray()]));
          if (incoming.method() !== "HEAD" && ![204, 205, 304].includes(reply.status()))
            inspect(document ? "HTML" : "response body", await reply.body());
          await route.fulfill({ response: reply });
          await reply.dispose();
        } catch {
          findings.add("response capture failed");
          await route.abort().catch(() => undefined);
        }
      });
      return async () => {
        await context.unrouteAll({ behavior: "wait" });
        context.off("response", observeRedirect);
        await Promise.all(redirectReads);
      };
    },
    async inspectPhoneEntry(page: Page) {
      // innerText is rendered text. The editable input's value is a DOM property, outside that text.
      inspect("visible DOM", await page.locator("body").innerText());
    },
    async check(directory: string, output: { stdout: Buffer; stderr: Buffer }) {
      const files = await readdir(directory, { withFileTypes: true, recursive: true });
      for (const file of files) {
        if (file.isFile()) inspect("static assets", await readFile(join(file.parentPath, file.name)));
      }
      inspect("stdout", output.stdout);
      inspect("stderr", output.stderr);
      expect(files.some((file) => file.isFile())).toBe(true);
      expect(responses, "recorded network responses").toBeGreaterThan(0);
      expect(documents, "recorded HTML responses").toBeGreaterThan(0);
      expect(phoneRequests, "positive sentinel in a charge request").toBe(1);
      expect(redirectBodies, "captured redirected response bodies").toBeGreaterThan(0);
      expect([...findings], "sentinel exposure by surface and kind").toEqual([]);
    },
  };
}
