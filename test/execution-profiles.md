# Perfiles de ejecución

> Cuántos workers usa cada batería de pruebas. Varios agentes comparten la
> máquina, así que el perfil por defecto es `ligero`.
>
> **Última actualización:** 2026-12-01

---

## Qué perfil usar

`TEST_PROFILE` elige el perfil; sin ella, `ligero`.

| Perfil | Cuándo |
| --- | --- |
| `ligero` (por defecto) | Siempre en local: hay otro trabajo en la máquina |
| `eficiente` | El CI (lo fija `.github/workflows/ci.yml`) |
| `rapido` | Solo con autorización explícita, con la máquina dedicada a las pruebas |

Un nombre inexacto falla y dice cuáles valen. `VITEST_MAX_WORKERS` gana al
perfil en todas las baterías, y también se acota.

## Los workers de cada perfil

La tabla vive en [setup/execution-profiles.ts](setup/execution-profiles.ts)
(`WORKERS`), y esta es su copia:

| Batería | `rapido` | `eficiente` | `ligero` |
| --- | ---: | ---: | ---: |
| `repo` | 4 | 2 | 1 |
| `unit` | 8 | 4 | 2 |
| `types` | 2 | 1 | 1 |
| `integration` | 4 | 2 | 1 |
| `arch` | 2 | 1 | 1 |
| `e2e` | 4 | 2 | 1 |
| `check-pey-mock` | 4 | 2 | 1 |
| `check-pey-types` | 2 | 1 | 1 |
| `check-pey-contract` | 4 | 2 | 1 |
| `check-verification` | 4 | 2 | 1 |
| `check-mutants` | 1 | 1 | 1 |
| `pey-capture` | 1 | 1 | 1 |
| `pey-capture-offline` | 1 | 1 | 1 |
| `repo-docker` | 1 | 1 | 1 |
| `repo-ci-tarball` | 1 | 1 | 1 |
| `postgres` | 2 | 2 | 1 |
| `mysql` | 1 | 1 | 1 |
| `mongodb` | 1 | 1 | 1 |
| `dynamodb` | 1 | 1 | 1 |
| `mcp` | 1 | 1 | 1 |

Cada valor, también el de `VITEST_MAX_WORKERS`, se acota a núcleos − 1 (nunca
menos de 1). `vitest.config.ts` le pasa a Vitest el override ya acotado.

**Las baterías en serie** (`fileParallelism: false`: `arch-mutants` y
`demo-integracion`) corren un solo worker, digan lo que digan su perfil y los
núcleos. El gate del CI las lee de
[`ci-serial-batteries.json`](setup/ci-serial-batteries.json), y una prueba exige
que esa lista sea exactamente la de los proyectos en serie.

## Procesos que el perfil no controla

El perfil limita los workers de Vitest. Las cargas que no pasan por él
(`docker build`, `next build`, instalar *tarballs*, levantar bases con Compose)
se corren de una en una y nunca a la vez que otra corrida de pruebas.
