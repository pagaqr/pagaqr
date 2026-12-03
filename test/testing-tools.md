# Herramientas de prueba

> Qué herramienta se usa para qué. Las versiones están en
> [docs/development/versiones.md](../docs/development/versiones.md).
>
> **Última actualización:** 2026-12-01

---

| Herramienta | Para qué |
| --- | --- |
| **Vitest** | Ejecutor de todo lo que no corre en navegador, con un proyecto por batería |
| **Vitest typecheck** (`*.test-d.ts`) | Contratos de tipos: `expectTypeOf` y `@ts-expect-error` |
| **fast-check** | Propiedades: centavos exactos y cotejo variando una dimensión a la vez |
| **Playwright + Chromium** | Checkout de extremo a extremo y CSP efectiva |
| **Ajv** | Contrato del adaptador de pey contra su OpenAPI |
| **pey simulado** (`@pagaqr/check/pey-mock`) | Cobros, consultas y avisos firmados con Standard Webhooks, con modos de falla |
| **Mutantes de Check** | Un parche por control que debe poner a Check en rojo |
| **StrykerJS** | Métrica de mutación opcional sobre el núcleo |
| **Cobertura V8** | Diagnóstico de líneas añadidas sin ejecutar; nunca un objetivo |
| **dependency-cruiser, ESLint y `tsc`** | Fronteras de la arquitectura, con sus mutantes en `tools/arch-mutants/` |

## Chromium para la demo

Instala el navegador con `pnpm -C apps/demo exec playwright install chromium`.
En Linux agrega `--with-deps` para instalar las bibliotecas del sistema.
`pnpm -C apps/demo e2e` prepara Postgres de prueba, ejecuta la build de
producción y arranca Next en loopback en un puerto libre. Usa los workers
de la batería `e2e`, con el perfil `ligero` por defecto. El CI comparte
la caché de Chromium por plataforma y lockfile.

La orden completa exige todos los casos del
[inventario de Chromium](setup/ci-browser-inventory.json). Al cambiar
un archivo o un título de prueba, actualiza su entrada en el mismo
commit. Para diagnosticar un caso puedes usar `e2e --grep <título>`.
La orden falla si no descubre pruebas o si alguna se omite.
