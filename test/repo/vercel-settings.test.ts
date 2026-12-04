import { execFileSync } from "node:child_process";
import { expect, test, vi } from "vitest";
import { enableDispatch, monitorProduction } from "../../tools/vercel-settings.js";

const project = {
  name: "demo-fixture",
  link: { type: "github", org: "pagaqr", repo: "pagaqr" },
  targets: { production: { url: "demo-fixture-build.vercel.app" } },
};
const env = {
  VERCEL_TOKEN: "synthetic-provider-authorization",
  VERCEL_TEAM_ID: "team_fixture",
  PAGAQR_DEMO_VERCEL_PROJECT: project.name,
};

test("only updates disabled deployment events on a verified project", async () => {
  const off = {
    ...project,
    gitProviderOptions: { disableRepositoryDispatchEvents: true, requireVerifiedCommits: true },
  };
  const on = {
    ...project,
    gitProviderOptions: { disableRepositoryDispatchEvents: false, requireVerifiedCommits: true },
  };
  const options: RequestInit[] = [];
  let pending: (typeof project)[] = [off, on, on];
  const provider: typeof fetch = (_url, init) => {
    options.push(init ?? {});
    return Promise.resolve(Response.json(pending.shift()));
  };
  expect(await enableDispatch(env, project.name, provider)).toBe(true);
  expect(options.map(({ method }) => method)).toEqual(["GET", "PATCH", "GET"]);
  const patch = options[1]?.body;
  expect(typeof patch).toBe("string");
  expect(JSON.parse(typeof patch === "string" ? patch : "{}")).toEqual({
    gitProviderOptions: { disableRepositoryDispatchEvents: false, requireVerifiedCommits: true },
  });

  pending = [project, on, on];
  options.length = 0;
  expect(await enableDispatch(env, project.name, provider)).toBe(true);
  expect(options.map(({ method }) => method)).toEqual(["GET", "PATCH", "GET"]);

  pending = [on];
  options.length = 0;
  expect(await enableDispatch(env, project.name, provider)).toBe(false);
  expect(options.map(({ method }) => method)).toEqual(["GET"]);

  const forbidden = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ ...off, link: { ...project.link, repo: "foreign" } }));
  await expect(enableDispatch(env, project.name, forbidden)).rejects.toThrow(
    "outside the PagaQR GitHub repository",
  );
  expect(forbidden).toHaveBeenCalledTimes(1);
});

test("probes the public production domain without forwarding API credentials", async () => {
  const headers = {
    "Content-Security-Policy": "script-src 'self' 'nonce-fixture' 'strict-dynamic'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Strict-Transport-Security": "max-age=31536000",
  };
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(project))
    .mockResolvedValueOnce(
      Response.json({
        domains: [
          { name: "demo-public.example.test", verified: true, gitBranch: null },
          { name: "preview.example.test", verified: true, gitBranch: "feature" },
        ],
      }),
    )
    .mockResolvedValueOnce(new Response("document", { headers }));
  await expect(monitorProduction(env, fetcher)).resolves.toBeUndefined();
  const requests = fetcher.mock.calls.map(([url, options]) => [
    typeof url === "string" ? url : url instanceof URL ? url.href : url.url,
    options?.method,
  ]);
  expect(requests).toEqual([
    ["https://api.vercel.com/v9/projects/demo-fixture?teamId=team_fixture", "GET"],
    ["https://api.vercel.com/v9/projects/demo-fixture/domains?teamId=team_fixture", "GET"],
    ["https://demo-public.example.test/", "GET"],
  ]);
  expect(fetcher.mock.calls[2]?.[1]?.headers).toEqual({});
  expect(fetcher.mock.calls[2]?.[1]?.redirect).toBe("manual");

  fetcher
    .mockReset()
    .mockResolvedValueOnce(Response.json(project))
    .mockResolvedValueOnce(
      Response.json({
        domains: [
          { name: "demo-public.example.test", verified: true, gitBranch: null },
          { name: "preview.example.test", verified: true, gitBranch: "feature" },
        ],
      }),
    )
    .mockResolvedValueOnce(new Response("document"));
  await expect(monitorProduction(env, fetcher)).rejects.toThrow("nonce");
});

test("loads the Vercel command in native Node", () => {
  expect(() =>
    execFileSync(
      process.execPath,
      ["--input-type=module", "-e", 'await import("./tools/vercel-settings.ts")'],
      { cwd: new URL("../../", import.meta.url) },
    ),
  ).not.toThrow();
});
