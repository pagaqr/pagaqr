import { expect, test } from "vitest";
import { createCspReportReceiver, receiveCspReport } from "../../src/store/csp-reports";

const url = "https://store.example.test/api/security/csp";
const create = (body: string, mediaType = "application/csp-report") =>
  new Request(url, { method: "POST", headers: { "Content-Type": mediaType }, body });

test("keeps browser policy reports bounded and logs only known directives", async () => {
  const out: string[] = [];
  const log = (line: string) => {
    out.push(line);
  };
  const request = create(
    JSON.stringify({
      "csp-report": {
        "effective-directive": "script-src",
        "source-file": "diagnostic-sentinel",
        "script-sample": "content-sentinel",
      },
    }),
  );
  expect((await receiveCspReport(request, log)).status).toBe(204);
  expect(out.map((line): unknown => JSON.parse(line))).toMatchObject([
    { event: "csp_violation", component: "csp", fields: { directives: ["script-src"] } },
  ]);
  expect((await receiveCspReport(create(" ".repeat(8_193)), log)).status).toBe(413);
  expect((await receiveCspReport(create("{}", "text/plain"), log)).status).toBe(415);
  expect(out).toHaveLength(1);
});

// Breaks with: logging every report again; a flood of reports then becomes a flood of log lines.
test("logs each known directive at most once a minute, however many reports arrive", async () => {
  let now = 1_000_000;
  const receive = createCspReportReceiver(() => now);
  const out: string[] = [];
  const log = (line: string) => {
    out.push(line);
  };
  const report = (directive: string) =>
    create(JSON.stringify({ "csp-report": { "effective-directive": directive } }));
  for (let i = 0; i < 100; i++) expect((await receive(report("script-src"), log)).status).toBe(204);
  expect(out).toHaveLength(1);
  await receive(report("img-src"), log);
  expect(out).toHaveLength(2);
  now += 59_999;
  await receive(report("script-src"), log);
  expect(out).toHaveLength(2);
  now += 1;
  await receive(report("script-src"), log);
  expect(
    out.map((line) => (JSON.parse(line) as { fields: { directives: string[] } }).fields.directives),
  ).toEqual([["script-src"], ["img-src"], ["script-src"]]);
});
