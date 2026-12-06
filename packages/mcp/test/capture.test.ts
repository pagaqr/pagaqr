import { mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { build, manifest, PACKAGE, requestMcp } from "./support.js";

const CANARY = "pey_fixture_key_not_for_stdout_59234";

test("packages the human capture separately from the MCP server", () => {
  expect(manifest(PACKAGE).bin?.["pagaqr-capture"]).toBe("./dist/capture-cli.js");
});

test("offers the local capture without reflecting a chat canary", async () => {
  expect(manifest(PACKAGE).bin?.["pagaqr-capture"]).toBe("./dist/capture-cli.js");
  using project = mkdtempDisposableSync(join(tmpdir(), "pagaqr-capture-handoff-"));
  const file = join(project.path, ".env.local");
  writeFileSync(file, CANARY);
  const requests = [
    { method: "tools/call", params: { name: "local_key_capture" } },
    { method: "tools/call", params: { name: "local_key_capture", arguments: { [CANARY]: CANARY } } },
  ];
  const { results, stdout, stderr } = await requestMcp(build(), project.path, requests, {
    installer: true,
    canary: CANARY,
  });
  expect(results[0]).toMatchObject({
    structuredContent: { status: "terminal_required", command: "npx -y -p @pagaqr/mcp pagaqr-setup" },
  });
  expect(results[1]).toMatchObject({ structuredContent: { error: "arguments_not_allowed" }, isError: true });
  expect(stdout + stderr).not.toContain(CANARY);
  expect(readFileSync(file, "utf8")).toBe(CANARY);
});
