# Variables de entorno

> Referencia de las variables que lee el repositorio. Las del SDK y de la demo
> se añaden aquí en cuanto existan.
>
> **Última actualización:** 2026-12-01

---

## Pruebas

| Variable | Valores | Por defecto | Qué hace |
| --- | --- | --- | --- |
| `TEST_PROFILE` | `rapido`, `eficiente`, `ligero` | `ligero` | Elige cuántos workers usa cada batería de pruebas. Un nombre inexacto falla y dice cuáles valen. El CI fija `eficiente` |
| `VITEST_MAX_WORKERS` | entero ≥ 1 | — | Gana al perfil en todas las baterías; se acota a núcleos − 1. Un valor inválido falla |

La tabla de workers por batería y perfil está en
[test/execution-profiles.md](../test/execution-profiles.md).
