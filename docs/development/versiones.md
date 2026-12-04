# Versiones de dependencias

> Fuente de las versiones que fija el catálogo de `pnpm-workspace.yaml`.
> `tools/check-catalog.mjs` exige que ambos coincidan.

---

## Criterio

Se usa la **versión estable más reciente**. Donde el proyecto distingue una
línea de soporte largo (LTS), se elige esa. Si la más reciente es incompatible
con otra pieza del stack, se usa la más reciente compatible y se anota cuándo
subir. Las versiones se verificaron contra el registro de npm, Docker Hub y las
publicaciones oficiales el 2026-12-01.

## Runtime y herramientas

| Paquete | Versión | Nota |
| --- | --- | --- |
| `typescript` | 6.0.3 | La 7 aún no la admite `typescript-eslint` (exige `<6.1.0`) |
| `@types/node` | 26.6.11 | |
| `eslint` | 10.16.0 | |
| `@eslint/js` | 10.0.1 | |
| `typescript-eslint` | 8.74.0 | |
| `globals` | 17.15.0 | |
| `jiti` | 2.7.0 | Carga `eslint.config.ts` |
| `dependency-cruiser` | 18.9.0 | Fronteras de la arquitectura |
| `eslint-plugin-boundaries` | 7.4.5 | Respaldo de las fronteras |
| `prettier` | 3.10.1 | |
| `parse5` | 8.1.1 | Lectura de atributos de los documentos en las pruebas. [Versión oficial](https://github.com/inikulin/parse5/releases/tag/v8.1.1). |
| `markdownlint-cli2` | 0.24.2 | |
| `tsdown` | 0.23.7 | Compilación de las librerías |
| `rolldown` | 1.3.4 | El mismo bundler que usa `tsdown`; las pruebas empaquetan `pagaqr` para el navegador como lo haría una tienda |
| `@changesets/cli` | 3.1.0 | Versionado y publicación |
| `yaml` | 2.9.1 | Lectura de YAML en herramientas y pruebas |

Node.js 26.14.0 LTS (`.node-version`) en desarrollo y CI; los paquetes
publicables declaran `engines.node >=24`. Gestor: pnpm 12.25.1.

## Producto y adaptadores

| Paquete | Versión | Nota |
| --- | --- | --- |
| `standardwebhooks` | 1.3.0 | |
| `zod` | 4.6.7 | |
| `pg` | 8.23.1 | |
| `@types/pg` | 8.23.1 | |
| `mysql2` | 3.26.0 | |
| `mongodb` | 7.9.1 | Driver |
| `@aws-sdk/client-dynamodb` | 3.1183.0 | |
| `@aws-sdk/lib-dynamodb` | 3.1183.0 | |
| `express` | 5.3.0 | |
| `@types/express` | 5.0.6 | |
| `@modelcontextprotocol/server` | 2.4.0 | SDK v2 |
| `next` | 16.5.0 | |
| `react` | 19.3.1 | |
| `react-dom` | 19.3.1 | |
| `@types/react` | 19.3.3 | Tipos de React que Next exige para compilar con TypeScript, publicados el 2026-11-25 |
| `@types/react-dom` | 19.3.0 | Tipos de `react-dom`; pide `@types/react` `^19.3.0`. Publicados el 2026-09-09 |
| `@vercel/functions` | 3.12.0 | |
| `@netlify/plugin-nextjs` | 5.16.10 | |
| `server-only` | 0.0.1 | |
| `qrcode` | 1.5.4 | Codificador PNG de las rutas Fetch, publicado el 2024-08-05 |
| `@types/qrcode` | 1.5.6 | Tipos del codificador, publicados el 2025-10-24 |

## Pruebas

| Paquete | Versión | Nota |
| --- | --- | --- |
| `vitest` | 5.1.2 | |
| `@vitest/coverage-v8` | 5.1.2 | |
| `fast-check` | 4.11.0 | |
| `@fast-check/vitest` | 0.6.1 | |
| `@playwright/test` | 1.65.2 | |
| `@testing-library/react` | 16.3.3 | Pruebas de los componentes de React, publicada el 2026-08-27 |
| `@testing-library/dom` | 10.4.2 | La pide `@testing-library/react` como *peer* (`^10.0.0`), publicada el 2026-09-13 |
| `@testing-library/user-event` | 14.6.14 | Interacciones de la persona en las pruebas, publicada el 2026-12-02 |
| `jsdom` | 31.0.1 | Entorno DOM de Vitest para los componentes, publicada el 2026-11-13 |
| `axe-core` | 4.14.1 | Revisión automática de accesibilidad en las pruebas, publicada el 2026-11-16 |
| `@stryker-mutator/core` | 10.1.1 | |
| `@stryker-mutator/vitest-runner` | 10.1.1 | |
| `@stryker-mutator/typescript-checker` | 10.1.1 | |
| `ajv` | 8.20.0 | |
| `ajv-formats` | 3.0.1 | |

## Bases de datos (imágenes de Docker y servicios del CI)

| Motor | Versión | Nota |
| --- | --- | --- |
| PostgreSQL | 19.0 | |
| MySQL | 9.7.4 LTS | La 26.x es la línea de innovación, de soporte corto |
| MongoDB | 9.0.8 | |
| DynamoDB Local | 3.3.2 | Solo para pruebas |

## Seguridad del repositorio

Estas herramientas quedan fuera del catálogo de npm. Versiones y referencias
verificadas el 2026-12-02 en las publicaciones de sus mantenedores.

| Herramienta | Versión | Referencia |
| --- | --- | --- |
| Gitleaks CLI | 8.30.1 | [Publicación oficial](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1) |
| Gitleaks Action del fabricante | v3.0.0 | [Publicación oficial](https://github.com/gitleaks/gitleaks-action/releases/tag/v3.0.0), commit `e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e` |
| Acción de instalación de Gitleaks en el CI | v1.4.0 | [Publicación de gacts/gitleaks](https://github.com/gacts/gitleaks/releases/tag/v1.4.0), commit `cefb14c48dd747562cb3de7727c1fdb4001839ec` |

La acción de instalación entrega la versión fijada del CLI. El job ejecuta
el escaneo completo en el checkout de Actions. El wrapper del fabricante
limita los eventos push y pull request al primer padre y requiere una
licencia para organizaciones. [Argumentos del wrapper fijado](https://github.com/gitleaks/gitleaks-action/blob/e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e/src/gitleaks.js#L92-L121).

La política de pnpm fija `minimumReleaseAge` en 1440 minutos. Da un día para
reaccionar ante publicaciones problemáticas y mantiene las excepciones
por versión exacta. `strictDepBuilds: true` exige una decisión explícita
antes de ejecutar un script de instalación de terceros.
[Resolución de dependencias](https://pnpm.io/settings/dependency-resolution#minimumreleaseage)
· [Scripts de instalación](https://pnpm.io/settings/build#strictdepbuilds).
