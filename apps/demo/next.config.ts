import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Next resolves pagaqr through its package exports, like a real store, so the browser guard
  // applies. The source paths in tsconfig.json are only for tsc and Vitest.
  typescript: { tsconfigPath: "tsconfig.next.json" },
};

export default config;
