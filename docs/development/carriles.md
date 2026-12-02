# Carriles de desarrollo

> Cómo se reparte el trabajo entre los dos agentes de desarrollo sin pisarse:
> quién es dueño de cada ruta y cómo se integra.
>
> **Última actualización:** 2026-12-01

---

## Los carriles

El desarrollo avanza en tres carriles en paralelo. Cada uno tiene su propio
árbol de git (un `git worktree` o un clon), su rama y su base de datos de
pruebas aislada.

| Carril | Árbol | Enfoque |
| --- | --- | --- |
| **A** (coordinación) | `d:\hackaton-codi-cdmx`, rama `main` | El recorrido crítico de seguridad: núcleo, persistencia atómica, cotejo del monto, auditoría contra los marcos y cobro real |
| **B** | `d:\hackaton-codi-cdmx-carril-b`, rama `carril-b` | La infraestructura que demuestra la seguridad: Check, pey simulado, mutantes, sonda de captura, CI, despliegue e instalador |
| **E** | Clon propio, una rama por plan, integración por pull request | La tienda de demo, el checkout del comprador y la amplitud de adaptadores y destinos |

## Propiedad de rutas

| Ruta | Dueño |
| --- | --- |
| `packages/pagaqr/` | A |
| `packages/postgres/` | A |
| `packages/checkout-react/` | E |
| `packages/mcp/` | B |
| `packages/check/src/contracts/persistence/` | A |
| `packages/check/` (el resto: entradas públicas, `package.json`, CLI, pey simulado, mutantes, manifiesto) | B |
| `packages/mysql/`, `packages/mongodb/`, `packages/dynamodb/`, `packages/express/` | E |
| `apps/demo/` (la tienda) | E |
| `apps/demo/src/app/api/pagaqr/` y `apps/demo/src/pagaqr/` (la integración del SDK en la demo) | A |
| La configuración de cada destino de despliegue de `apps/demo` | B (Vercel); E (Netlify, Docker y Cloud Run) |
| `tools/arch-mutants/`, `tools/check-catalog.mjs` | A |
| `tools/pey-capture/`, `tools/tarball-smoke/` | B |
| `test/` (raíz: guías, perfiles, pruebas transversales) | A |
| `docs/` | Cada carril documenta lo suyo; A integra el índice |
| `.github/` y todo fichero de la raíz: manifiesto, workspace y lockfile; la configuración de TypeScript, ESLint, dependency-cruiser, Vitest, Prettier, markdownlint, el editor y Git; `.node-version`; `CHANGELOG.md` y los documentos raíz | Solo cambian en una integración (ver abajo) |

## Integración

- **Responsable único:** la coordinación (carril A) materializa los cambios de
  lockfile, workspace, configuración de Vitest y CI en cada integración.
- **Dependencias:** cada carril añade sus dependencias con `"catalog:"`. Si
  necesita un paquete que no está en el catálogo, lo pide; la coordinación lo
  añade al catálogo y a [versiones.md](versiones.md). Al integrar, el lockfile se
  regenera con `pnpm install` sobre la unión.
- **Pruebas:** una sola corrida a la vez en la máquina, reservada con su inicio
  y su fin; perfil `ligero` por defecto (ver
  [test/execution-profiles.md](../../test/execution-profiles.md)).
- **Commits:** cada carril commitea en su rama; la coordinación integra.
- **Pull requests:** el carril E entra a `main` por pull request. El CI tiene
  que estar en verde, y la coordinación audita el plan antes de fusionarlo.
  Los cambios a ficheros de integración que su trabajo necesite (un proyecto
  de Vitest o su fila de perfiles) van en el mismo PR, y la coordinación los
  revisa ahí.

## Contrato de exportación de `@pagaqr/check`

| Subruta | Contenido | Dueño |
| --- | --- | --- |
| `@pagaqr/check/contracts/persistence` | Suite de contrato del puerto de persistencia, que pasa cada adaptador (propio o de terceros) | A |
| `@pagaqr/check/pey-mock` | pey simulado: rutas del API, avisos firmados y modos de falla | B |
| `@pagaqr/check/cli` | CLI de verificación, mutantes e informe | B |
