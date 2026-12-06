import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { checkCheckoutAssets, monitorCheckoutAssets } from "../../tools/checkout-asset-inventory.js";

const origin = "https://store.example";
const page = origin + "/payment";
const provider = "https://synthetic.provider.example";
const text = 'const merchant = "sample";';
const integrity = "sha256-" + createHash("sha256").update("synthetic provider script").digest("base64");
const response = {
  page,
  headers: {
    "content-security-policy": "default-src 'self'; script-src 'self' " + provider,
    "x-content-type-options": "nosniff",
  },
  html:
    "<html><script>" +
    text +
    '</script><script src="' +
    provider +
    '/widget.js" integrity="' +
    integrity +
    '" crossorigin="anonymous"></script></html>',
};
const inline = "sha256-" + createHash("sha256").update(text).digest("base64");
const baseline = {
  page,
  headers: response.headers,
  scripts: [
    { resource: "inline", integrity: inline, purpose: "checkout boot", owner: "store", change: "PAY-1" },
    {
      resource: provider + "/widget.js",
      integrity,
      purpose: "payment example",
      owner: "store",
      change: "PAY-2",
    },
  ],
  htmlSha256: createHash("sha256").update(response.html).digest("hex"),
};

const inspect = (actual = response, approval = baseline) => checkCheckoutAssets(actual, approval);

test("requires every executable checkout script to be authorized for that page", () => {
  expect(inspect()).toEqual([]);
  expect(inspect(response, { ...baseline, scripts: baseline.scripts.slice(0, 1) })).toContain(
    "script_inventory_mismatch",
  );
  expect(
    inspect(response, {
      ...baseline,
      scripts: baseline.scripts.map((script) => ({ ...script, change: "" })),
    }),
  ).toContain("script_authorization_missing");
  expect(inspect({ ...response, page: origin + "/catalog" })).toContain("page_outside_inventory");
  const additional = {
    ...response,
    html: response.html.replace("</html>", "<script>/* synthetic */</script></html>"),
  };
  expect(inspect(additional)).toContain("script_inventory_mismatch");
});

test("flags a benign modification of an approved checkout response", () => {
  expect(inspect()).toEqual([]);
  expect(
    inspect({ ...response, html: response.html.replace("<html>", "<html><!-- updated label -->") }),
  ).toEqual(["content_changed"]);
  expect(
    inspect({ ...response, headers: { ...response.headers, "x-content-type-options": "synthetic-change" } }),
  ).toEqual(["headers_changed"]);
  const changed = { ...response, html: response.html.replace(integrity, inline) };
  expect(inspect(changed)).toEqual(["script_inventory_mismatch", "content_changed"]);
});

test("rejects a checkout response with a different base for script resolution", () => {
  const html = response.html.replace(
    "<html>",
    '<html><head><base href="https://synthetic.provider.example/"></head>',
  );
  const htmlSha256 = createHash("sha256").update(html).digest("hex");
  expect(inspect({ ...response, html }, { ...baseline, htmlSha256 })).toEqual(["unsupported_base_url"]);
});

test("rejects a matching script inventory if its integrity values are not digests", () => {
  const html = response.html.replace(integrity, "synthetic-invalid-integrity");
  const htmlSha256 = createHash("sha256").update(html).digest("hex");
  const scripts = baseline.scripts.map((script) =>
    script.integrity === integrity ? { ...script, integrity: "synthetic-invalid-integrity" } : script,
  );
  expect(inspect({ ...response, html }, { ...baseline, htmlSha256, scripts })).toEqual([
    "script_authorization_missing",
  ]);
});

test("checks the exact reviewed HTTPS page without forwarding credentials or following redirects", async () => {
  const fetchPage: typeof fetch = (url, options) => {
    expect(url).toEqual(new URL(page));
    expect(options).toMatchObject({ method: "GET", redirect: "error", credentials: "omit" });
    expect(new Headers(options?.headers).has("authorization")).toBe(false);
    expect(new Headers(options?.headers).has("cookie")).toBe(false);
    return Promise.resolve(
      new Response(response.html, {
        headers: { ...response.headers, "content-type": "text/html; charset=utf-8" },
      }),
    );
  };
  await expect(monitorCheckoutAssets(baseline, fetchPage)).resolves.toEqual([]);
});

test("reports changed checkout headers and content without retaining the response", async () => {
  const fetchPage: typeof fetch = () =>
    Promise.resolve(
      new Response(response.html + "<!-- synthetic checkout change -->", {
        headers: {
          ...response.headers,
          "content-type": "text/html",
          "x-content-type-options": "synthetic-change",
        },
      }),
    );
  await expect(monitorCheckoutAssets(baseline, fetchPage)).resolves.toEqual([
    "content_changed",
    "headers_changed",
  ]);
});

test("refuses an unreviewable URL or a response outside the monitoring contract", async () => {
  let requested = false;
  const fetchPage: typeof fetch = () => {
    requested = true;
    return Promise.resolve(new Response("unavailable", { status: 503 }));
  };
  await expect(
    monitorCheckoutAssets({ ...baseline, page: "http://store.example/payment" }, fetchPage),
  ).rejects.toThrow("Expected a public HTTPS checkout URL");
  expect(requested).toBe(false);
  await expect(monitorCheckoutAssets(baseline, fetchPage)).rejects.toThrow(
    "Expected a successful HTML checkout response",
  );
  await expect(
    monitorCheckoutAssets(baseline, () =>
      Promise.resolve(
        new Response("x".repeat(1024 * 1024 + 1), { headers: { "content-type": "text/html" } }),
      ),
    ),
  ).rejects.toThrow("Checkout response exceeds the monitoring limit");
});

test("emits a failure for the synthetic header change without fetching a page", async () => {
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("../../tools/checkout-asset-inventory.ts", import.meta.url)), "exercise"],
    { encoding: "utf8" },
  );
  expect(result.status).toBe(1);
  expect(JSON.parse(result.stdout)).toEqual({ findings: ["headers_changed"], synthetic: true });
});
