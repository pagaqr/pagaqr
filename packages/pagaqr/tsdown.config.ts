import { defineConfig } from "tsdown";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    pey: "src/adapters/pey/index.ts",
    fetch: "src/adapters/fetch/index.ts",
    app: "src/entry/app.ts",
    "browser-guard": "src/entry/browser-guard.ts",
    "throw-in-browser": "src/entry/throw-in-browser.ts",
  },
  format: "esm",
  platform: "node",
  target: "node24",
  dts: true,
  clean: true,
  outDir: "dist",
  fixedExtension: false,
});
