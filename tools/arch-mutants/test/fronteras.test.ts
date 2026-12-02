import { describe, expect, test } from "vitest";
import { depcruiseViolations, eslintRules, withMutants } from "./harness.js";

const CORE = "packages/pagaqr/src/core/__arch_mutant__.ts";
const APP = "packages/pagaqr/src/app/__arch_mutant__.ts";
const COMPOSITION = "packages/pagaqr/src/composition/__arch_mutant__.ts";
const APP_BOUNDARY = "app-sin-adaptadores-ni-composicion";
const SRC = "packages/pagaqr/src/__arch_mutant__";
const CHECKOUT = "packages/checkout-react/src/__arch_mutant__.ts";

const rulesOf = (file: string) =>
  depcruiseViolations()
    .filter((v) => v.from.endsWith(file.replace(/^.*\//, "")) || v.from.includes("__arch_mutant__"))
    .map((v) => v.rule);

describe("architecture boundaries (dependency graph)", () => {
  test("the clean tree has no boundary violations", () => {
    expect(depcruiseViolations()).toEqual([]);
  });

  test("the core does not import adapters", async () => {
    const rules = await withMutants({ [CORE]: "import '../adapters/pey/index.js';\nexport {};\n" }, () =>
      rulesOf(CORE),
    );
    expect(rules).toContain("core-sin-adaptadores");
  });

  test("the core does not import adapters even with import type", async () => {
    const rules = await withMutants(
      {
        [CORE]: "import type * as Fetch from '../adapters/fetch/index.js';\nexport type X = typeof Fetch;\n",
      },
      () => rulesOf(CORE),
    );
    expect(rules).toContain("core-sin-adaptadores");
  });

  // Breaks with: going back to a blocklist of adapter folders, which a re-exporting file outside the core slips past.
  test("the core does not reach adapters through a file outside the core", async () => {
    const violations = await withMutants(
      {
        [CORE]: "import '../__arch_mutant___shim.js';\nexport {};\n",
        [`${SRC}_shim.ts`]: "export * from './adapters/pey/index.js';\n",
      },
      () => depcruiseViolations(),
    );
    expect(
      violations.some((v) => v.rule === "core-sin-adaptadores" && v.from.endsWith("core/__arch_mutant__.ts")),
    ).toBe(true);
  });

  test("the core does not import its own package", async () => {
    const rules = await withMutants({ [CORE]: "import 'pagaqr';\nexport {};\n" }, () => rulesOf(CORE));
    expect(rules).toContain("core-sin-adaptadores");
  });

  test("the core does not import other pagaqr packages", async () => {
    const rules = await withMutants({ [CORE]: "import '@pagaqr/postgres';\nexport {};\n" }, () =>
      rulesOf(CORE),
    );
    expect(rules).toContain("core-sin-paquetes-pagaqr");
  });

  test("the core does not import Node modules", async () => {
    const rules = await withMutants({ [CORE]: "import 'node:crypto';\nexport {};\n" }, () => rulesOf(CORE));
    expect(rules).toContain("core-sin-modulos-node");
  });

  test("composition may import adapters", async () => {
    const rules = await withMutants({ [COMPOSITION]: "import '../adapters/pey/index.js';\n" }, () =>
      rulesOf(COMPOSITION),
    );
    expect(rules).not.toContain(APP_BOUNDARY);
  });

  test("rejects app reaching adapters through the package barrel", async () => {
    const violations = await withMutants({ [APP]: "import '../index.js';\n" }, depcruiseViolations);
    expect(violations).toContainEqual({
      rule: APP_BOUNDARY,
      from: APP,
      to: "packages/pagaqr/src/adapters/logger/index.ts",
    });
  });

  test("rejects app reaching composition through a dynamic import", async () => {
    const violations = await withMutants(
      { [APP]: "void import('../composition/pagaqr.js');\n" },
      depcruiseViolations,
    );
    expect(violations).toContainEqual({
      rule: APP_BOUNDARY,
      from: APP,
      to: "packages/pagaqr/src/composition/pagaqr.ts",
    });
  });

  test("rejects app reaching adapters through type imports", async () => {
    const violations = await withMutants(
      {
        [APP]:
          "import type { SafeLogger } from '../adapters/logger/index.js';\nexport type X = SafeLogger;\n",
      },
      depcruiseViolations,
    );
    expect(violations).toContainEqual({
      rule: APP_BOUNDARY,
      from: APP,
      to: "packages/pagaqr/src/adapters/logger/index.ts",
    });
  });

  test("requires a literal dynamic import in an app helper", async () => {
    const helper = `${SRC}_dynamic.ts`;
    const lint = await withMutants(
      {
        [APP]: "import '../__arch_mutant___dynamic.js';\n",
        [helper]: "const target = './adapters/logger/index.js';\nvoid import(target);\n",
      },
      () => eslintRules(helper),
    );
    expect(lint).toContain("no-restricted-syntax");
  });

  test("allows an analyzable import of the core from app", async () => {
    const lint = await withMutants({ [APP]: "void import('../core/money.js');\n" }, () => eslintRules(APP));
    expect(lint).not.toContain("no-restricted-syntax");
  });

  test("production code does not import @pagaqr/check", async () => {
    const rules = await withMutants({ [`${SRC}.ts`]: "import '@pagaqr/check';\nexport {};\n" }, () =>
      rulesOf(`${SRC}.ts`),
    );
    expect(rules).toContain("produccion-sin-check");
  });

  test("production code does not reach @pagaqr/check transitively", async () => {
    const violations = await withMutants(
      {
        [`${SRC}_a.ts`]: "import './__arch_mutant___b.js';\nexport {};\n",
        [`${SRC}_b.ts`]: "import '@pagaqr/check';\nexport {};\n",
      },
      () => depcruiseViolations(),
    );
    expect(
      violations.some((v) => v.rule === "produccion-sin-check" && v.from.endsWith("__arch_mutant___a.ts")),
    ).toBe(true);
  });

  test("production code does not import devDependencies", async () => {
    const rules = await withMutants({ [`${SRC}.ts`]: "import 'vitest';\nexport {};\n" }, () =>
      rulesOf(`${SRC}.ts`),
    );
    expect(rules).toContain("produccion-sin-dev-deps");
  });

  // Breaks with: removing the rule that keeps relative imports of production code inside a src/ folder.
  test("production code does not reach devDependencies through a file outside src", async () => {
    const helper = "packages/pagaqr/test/__arch_mutant___helper.ts";
    const violations = await withMutants(
      {
        [`${SRC}_leak.ts`]: "import '../test/__arch_mutant___helper.js';\nexport {};\n",
        [helper]: "import 'vitest';\nexport const x = 1;\n",
      },
      () => depcruiseViolations(),
    );
    expect(
      violations.some(
        (v) => v.rule === "produccion-dentro-de-src" && v.from.endsWith("__arch_mutant___leak.ts"),
      ),
    ).toBe(true);
  });

  test("tests may import devDependencies", async () => {
    const file = "packages/pagaqr/test/__arch_mutant__.ts";
    const rules = await withMutants({ [file]: "import 'vitest';\nexport {};\n" }, () => rulesOf(file));
    expect(rules).not.toContain("produccion-sin-dev-deps");
  });

  test("checkout-react may import types from pagaqr", async () => {
    const { rules, lint } = await withMutants(
      { [CHECKOUT]: "import type { PaymentState } from 'pagaqr';\nexport type S = PaymentState;\n" },
      async () => ({ rules: rulesOf(CHECKOUT), lint: await eslintRules(CHECKOUT) }),
    );
    expect(rules).not.toContain("checkout-solo-tipos");
    expect(lint).toEqual([]);
  });

  // Breaks with: removing @typescript-eslint/no-import-type-side-effects. Under verbatimModuleSyntax,
  // `import { type X } from "pagaqr"` is emitted as `import {} from "pagaqr"`, which loads the server SDK.
  test("checkout-react cannot load pagaqr at runtime through inline type specifiers", async () => {
    const lint = await withMutants(
      { [CHECKOUT]: "import { type PaymentState } from 'pagaqr';\nexport type S = PaymentState;\n" },
      () => eslintRules(CHECKOUT),
    );
    expect(lint).toContain("@typescript-eslint/no-import-type-side-effects");
  });

  test("checkout-react only imports types from pagaqr", async () => {
    const rules = await withMutants(
      {
        [CHECKOUT]: "import { centavosSinValidar } from 'pagaqr';\nexport const c = centavosSinValidar(1);\n",
      },
      () => rulesOf(CHECKOUT),
    );
    expect(rules).toContain("checkout-solo-tipos");
  });

  test("every boundary rejects its mutant and the clean tree passes", async () => {
    expect(depcruiseViolations()).toEqual([]);
    const adapters = await withMutants({ [CORE]: "import '../adapters/pey/index.js';\nexport {};\n" }, () =>
      rulesOf(CORE),
    );
    expect(adapters).toContain("core-sin-adaptadores");
    const check = await withMutants({ [`${SRC}.ts`]: "import '@pagaqr/check';\nexport {};\n" }, () =>
      rulesOf(`${SRC}.ts`),
    );
    expect(check).toContain("produccion-sin-check");
  });
});
