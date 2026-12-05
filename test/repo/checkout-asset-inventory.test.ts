import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { checkCheckoutAssets } from "../../tools/checkout-asset-inventory.js";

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
