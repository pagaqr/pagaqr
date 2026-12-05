import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/build/**",
      "**/.next/**",
      "**/.netlify/**",
      "**/coverage/**",
      "temp/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // With verbatimModuleSyntax, `import { type X } from "m"` is emitted as `import {} from "m"`,
    // which still loads "m" at runtime. Type-only imports must say so (`import type`): in the
    // browser checkout, loading pagaqr would pull in the server SDK and its guard.
    files: ["**/*.ts", "**/*.tsx", "**/*.mts", "**/*.cts"],
    rules: {
      "@typescript-eslint/no-import-type-side-effects": "error",
    },
  },
  {
    files: ["**/*.mjs", "**/*.cjs", "**/*.js"],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ["packages/pagaqr/src/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "ImportExpression[source.type!='Literal']",
          message: "Use a literal import specifier so the dependency graph can check it.",
        },
      ],
    },
  },
  {
    // The functional core receives values and returns values: no I/O, no
    // environment and no clock. The shell passes the current time in.
    files: ["packages/pagaqr/src/core/**/*.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "The core does no I/O: the shell calls the gateway." },
        { name: "process", message: "The core reads no environment: configuration comes in as values." },
        { name: "Date", message: "The core has no clock: the shell passes the time as a value." },
      ],
      "no-restricted-properties": [
        "error",
        { object: "globalThis", property: "fetch", message: "The core does no I/O." },
        { object: "globalThis", property: "process", message: "The core reads no environment." },
        { object: "globalThis", property: "Date", message: "The core has no clock." },
      ],
      "no-restricted-imports": ["error", { paths: ["node:process", "process", "node:timers"] }],
      "@typescript-eslint/no-restricted-types": [
        "error",
        { types: { Date: "The core has no clock: use an epoch value passed in by the shell." } },
      ],
    },
  },
);
