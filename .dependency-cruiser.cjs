// Fronteras de la arquitectura hexagonal de PagaQR. Cada regla tiene su
// mutante en tools/arch-mutants/: si una regla deja de fallar ante su
// violación, la prueba correspondiente se pone en rojo.

/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "core-sin-adaptadores",
      comment:
        "El núcleo funcional solo depende del núcleo: ni adaptadores (tampoco a través de otro fichero ni por import type), ni el propio paquete, ni nada fuera de src/core/.",
      severity: "error",
      from: { path: "^packages/pagaqr/src/core/" },
      to: { pathNot: "^packages/pagaqr/src/core/" },
    },
    {
      name: "core-sin-paquetes-pagaqr",
      comment: "El núcleo no depende de otros paquetes del monorepo.",
      severity: "error",
      from: { path: "^packages/pagaqr/src/core/" },
      to: { path: "^(@pagaqr/|packages/(?!pagaqr/))" },
    },
    {
      name: "core-sin-modulos-node",
      comment: "El núcleo no usa módulos de Node: recibe valores y devuelve valores.",
      severity: "error",
      from: { path: "^packages/pagaqr/src/core/" },
      to: { dependencyTypes: ["core"] },
    },
    {
      name: "app-sin-adaptadores-ni-composicion",
      comment:
        "La orquestación usa puertos. Detecta también el alcance indirecto por el barril o por las entradas compiladas.",
      severity: "error",
      from: { path: "^packages/pagaqr/src/app/" },
      to: { path: "^(packages/pagaqr/(src/(?:adapters|composition)/|dist/)|pagaqr(?:/|$))", reachable: true },
    },
    {
      name: "produccion-sin-check",
      comment:
        "El código de producción nunca alcanza @pagaqr/check (pey simulado y mutantes), ni de forma transitiva.",
      severity: "error",
      from: { path: "^packages/(?!check/)[^/]+/src/" },
      to: { path: "^(@pagaqr/check|packages/check/)", reachable: true },
    },
    {
      name: "produccion-sin-dev-deps",
      comment: "El código de producción solo importa dependencias declaradas como de producción o peer.",
      severity: "error",
      from: { path: "^packages/[^/]+/src/" },
      // A peer the package also lists as a dev dependency (to test against it) is still a peer.
      to: { dependencyTypes: ["npm-dev", "npm-no-pkg", "npm-unknown"], dependencyTypesNot: ["npm-peer"] },
    },
    {
      name: "produccion-dentro-de-src",
      comment:
        "Un import relativo del código de producción no sale de un src/: así ninguna devDependency se alcanza a través de test/ u otra carpeta.",
      severity: "error",
      from: { path: "^packages/[^/]+/src/" },
      to: { dependencyTypes: ["local"], pathNot: "^packages/[^/]+/src/" },
    },
    {
      name: "checkout-sin-sdk",
      comment:
        "El checkout del navegador no importa nada del SDK de servidor, ni tipos: habla con sus rutas HTTP y una prueba de tipos vigila que el contrato coincida.",
      severity: "error",
      from: { path: "^packages/checkout-react/src/" },
      to: { path: "^(packages/pagaqr/|pagaqr$)" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    // Only build noise is excluded: `dist/` must stay, because a package import
    // (pagaqr, vitest) resolves to a file inside it, and excluding it would
    // silently drop the very dependency a rule has to see.
    exclude: { path: "(^|/)(coverage|\\.next)/" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.base.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      extensions: [".ts", ".tsx", ".js", ".mjs", ".cjs", ".json"],
    },
  },
};
