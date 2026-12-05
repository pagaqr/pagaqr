import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Next resolves pagaqr through its package exports, like a real store, so the browser guard
  // applies. The source paths in tsconfig.json are only for tsc and Vitest.
  typescript: { tsconfigPath: "tsconfig.next.json" },
  // The workspace root, so a deployment traces the linked workspace packages the routes import.
  outputFileTracingRoot: fileURLToPath(new URL("../../", import.meta.url)),
  // The container image runs the self-contained server; Vercel and the browser tests keep the usual output.
  ...(process.env["PAGAQR_DEMO_STANDALONE"] === "1" ? { output: "standalone" as const } : {}),
};

export default config;
