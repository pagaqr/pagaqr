# OWASP Top 10 for LLM Applications 2026 (2026-08-04)

> Registro de requisitos para OWASP Top 10 for LLM Applications.
>
> **Última actualización** · 2026-12-06 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · OWASP Top 10 for LLM Applications, 2026 (2026-08-04).
- **Fuente** · <https://github.com/GenAI-Security-Project/GenAI-LLM-Top10/tree/main/2026/final>.
- **SHA-256** · Fuente citada por URL y versión.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 4 |
| Habilita | 2 |
| Parcial | 3 |
| No aplica | 1 |

Total de requisitos: 10.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| LLM01:2026 | Parcial |
| LLM03:2026 | Parcial |
| LLM05:2026 | Parcial |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| LLM01:2026 | Prompt Injection | Aplica | Parcial | `packages/mcp/test/diagnostics.test.ts:89` «reports fixed package identities and separates declaration from installation»; `packages/mcp/test/diagnostics.test.ts:250` «rejects unavailable tools and arguments without touching traps or changing the root»; `packages/mcp/test/capture.test.ts:13` «offers the local capture without reflecting a chat canary»; `packages/mcp/src/index.ts:53`; `.github/CODEOWNERS:4`; evidencia adicional en el registro de auditoría |
| LLM02:2026 | Sensitive Information Disclosure | Aplica | Cumple | `packages/mcp/test/capture.test.ts:13` «offers the local capture without reflecting a chat canary»; `packages/mcp/test/local-terminal.test.ts:110` «requires a local terminal and keeps the canary out of both CLI streams»; `packages/mcp/test/local-terminal.test.ts:130` «requires Git to exclude the secret path and rejects a tracked file»; `packages/mcp/test/diagnostics.test.ts:250` «rejects unavailable tools and arguments without touching traps or changing the root»; `test/repo/repository-security.test.ts:243` «blocks preparing a commit when gitleaks is missing»; `packages/mcp/README.md:38`; `.githooks/pre-commit:3` |
| LLM03:2026 | Excessive Agency | Aplica | Parcial | `packages/mcp/src/index.ts:74`; `packages/mcp/src/index.ts:53`; `packages/mcp/src/index.ts:83`; `packages/mcp/src/template.ts:17`; `packages/mcp/test/diagnostics.test.ts:243` «advertises the complete read-only tool snapshot»; `packages/mcp/test/installer.test.ts:233` «captures the installer tool surface in its own snapshot»; `packages/mcp/test/installer.test.ts:215` «rejects extra arguments or absent write authority and preserves a linked directory»; `packages/mcp/test/authority.test.ts:110` «limits each production module to its declared authorities»; `packages/mcp/README.md:18`; `packages/mcp/test/installer.test.ts:347` «records template outcomes without recording request arguments or project data»; `packages/mcp/README.md:61`; evidencia adicional en el registro de auditoría |
| LLM04:2026 | Supply Chain | Aplica | Cumple | `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:21`; `docs/security/evidencia/publicacion-0.7.0.md:55`; `pnpm-workspace.yaml:14`; `pnpm-workspace.yaml:61`; `packages/mcp/package.json:48`; `.github/workflows/release.yml:70`; `.github/workflows/release.yml:40`; `.github/dependabot.yml:3`; `packages/mcp/test/diagnostics.test.ts:277` «declares a standalone package without payment dependencies»; `.github/workflows/ci.yml:22` |
| LLM05:2026 | Data and Model Poisoning | Aplica | Parcial | `CONTRIBUTING.md:14`; `test/README.md:13`; `.github/workflows/ci.yml:298`; `.github/CODEOWNERS:4`; evidencia adicional en el registro de auditoría |
| LLM06:2026 | Unbounded Consumption | Indirecto (tienda) | Habilita | `packages/mcp/src/diagnose.ts:4`; `packages/mcp/src/diagnose.ts:15`; `packages/mcp/test/diagnostics.test.ts:89` «reports fixed package identities and separates declaration from installation»; `packages/mcp/test/diagnostics.test.ts:132` «distinguishes missing metadata from invalid, oversized and non-regular files»; `packages/mcp/test/authority.test.ts:110` «limits each production module to its declared authorities»; `packages/mcp/README.md:13`; `packages/mcp/README.md:16`; `docs/compliance/operacion-segura.md:50` |
| LLM07:2026 | Misinformation | Aplica | Cumple | `packages/mcp/test/installer.test.ts:57` «lists the local preview without claiming published recipes»; `packages/mcp/test/installer.test.ts:152` «compares the catalogue pins to the workspace and installs no dependencies»; `packages/mcp/test/installer.test.ts:190` «rejects a payment dependency outside the catalogue»; `packages/mcp/src/diagnose.ts:4`; `CLAUDE.md:47`; `.github/workflows/ci.yml:34`; `pnpm-workspace.yaml:61`; `packages/mcp/src/index.ts:76`; `packages/mcp/package.json:3`; `packages/mcp/test/installer.test.ts:296` «identifies the MCP server by the package version» |
| LLM08:2026 | Hidden Context Exposure | Indirecto (tienda) | Habilita | `packages/mcp/test/diagnostics.test.ts:243` «advertises the complete read-only tool snapshot»; `packages/mcp/test/installer.test.ts:233` «captures the installer tool surface in its own snapshot»; `packages/mcp/src/index.ts:80`; `packages/mcp/src/index.ts:90`; `packages/mcp/test/installer.test.ts:215` «rejects extra arguments or absent write authority and preserves a linked directory»; `packages/mcp/README.md:38`; `packages/mcp/README.md:41`; `docs/compliance/operacion-segura.md:55` |
| LLM09:2026 | Vector and Embedding Weaknesses | No aplica | No aplica | Fuera del alcance evaluado. |
| LLM10:2026 | Improper Output Handling | Aplica | Cumple | `packages/mcp/test/diagnostics.test.ts:89` «reports fixed package identities and separates declaration from installation»; `packages/mcp/test/diagnostics.test.ts:214` «rejects query and fragment without reflecting the supplied URL»; `packages/mcp/test/diagnostics.test.ts:222` «rejects ambiguous or non-public endpoint syntax»; `packages/mcp/src/webhook.ts:6`; `packages/mcp/test/generated-store.test.ts:202` «builds the installed template and pays through the generated routes»; `.github/workflows/release.yml:29`; `tools/deploy-verify.ts:63`; `.github/workflows/ci.yml:298` |
