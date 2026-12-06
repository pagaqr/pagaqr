# OWASP MCP Top 10 beta (ítems 2025, sin número de versión; repositorio en el commit 165fe0f78ef104459237b4a8e0f6e78db9b02391)

> Registro de requisitos para OWASP MCP Top 10.
>
> **Última actualización** · 2026-12-06 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · OWASP MCP Top 10, beta (ítems 2025, sin número de versión; repositorio en el commit 165fe0f78ef104459237b4a8e0f6e78db9b02391).
- **Fuente** · <https://github.com/OWASP/www-project-mcp-top-10>.
- **SHA-256** · Fuente citada por URL y versión.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 8 |
| Habilita | 2 |

Total de requisitos: 10.

## Hallazgos

Sin hallazgos abiertos.

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| MCP01:2025 | Token Mismanagement and Secret Exposure | Aplica | Cumple | `packages/mcp/test/capture.test.ts:9` «packages the human capture separately from the MCP server»; `packages/mcp/test/capture.test.ts:13` «offers the local capture without reflecting a chat canary»; `packages/mcp/test/local-terminal.test.ts:110` «requires a local terminal and keeps the canary out of both CLI streams»; `packages/mcp/test/local-terminal.test.ts:130` «requires Git to exclude the secret path and rejects a tracked file»; `packages/mcp/test/local-terminal.test.ts:149` «rechecks the ignore rule after the human prompt»; `packages/mcp/test/local-terminal.test.ts:190` «redacts invalid, cancelled, oversized and successful webhook captures»; `packages/mcp/test/diagnostics.test.ts:250` «rejects unavailable tools and arguments without touching traps or changing the root»; `packages/mcp/src/capture-store.ts:103` |
| MCP02:2025 | Privilege Escalation via Scope Creep | Aplica | Cumple | `packages/mcp/test/diagnostics.test.ts:243` «advertises the complete read-only tool snapshot»; `packages/mcp/test/installer.test.ts:233` «captures the installer tool surface in its own snapshot»; `packages/mcp/test/authority.test.ts:110` «limits each production module to its declared authorities»; `packages/mcp/src/index.ts:78` |
| MCP03:2025 | Tool Poisoning | Aplica | Cumple | `packages/mcp/src/index.ts:15`; `packages/mcp/src/index.ts:44`; `packages/mcp/test/diagnostics.test.ts:243` «advertises the complete read-only tool snapshot»; `packages/mcp/test/installer.test.ts:233` «captures the installer tool surface in its own snapshot» |
| MCP04:2025 | Software Supply Chain Attacks & Dependency Tampering | Aplica | Cumple | `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:21`; `docs/security/evidencia/publicacion-0.7.0.md:55`; `pnpm-workspace.yaml:14`; `pnpm-workspace.yaml:61`; `pnpm-workspace.yaml:62`; `packages/mcp/package.json:36`; `packages/mcp/package.json:48`; `.github/workflows/release.yml:40`; `.github/workflows/release.yml:70`; `.github/workflows/ci.yml:22`; `packages/mcp/test/diagnostics.test.ts:277` «declares a standalone package without payment dependencies» |
| MCP05:2025 | Command Injection & Execution | Aplica | Cumple | `packages/mcp/test/authority.test.ts:110` «limits each production module to its declared authorities»; `packages/mcp/src/capture-store.ts:49`; `packages/mcp/src/template.ts:17`; `packages/mcp/test/installer.test.ts:215` «rejects extra arguments or absent write authority and preserves a linked directory»; `packages/mcp/test/installer.test.ts:272` «rejects a hard-linked project manifest and a replaced project directory» |
| MCP06:2025 | Intent Flow Subversion | Aplica | Cumple | `packages/mcp/test/diagnostics.test.ts:89` «reports fixed package identities and separates declaration from installation»; `packages/mcp/test/diagnostics.test.ts:250` «rejects unavailable tools and arguments without touching traps or changing the root»; `packages/mcp/test/diagnostics.test.ts:166` «rejects an installed manifest linked to a private file»; `packages/mcp/src/diagnose.ts:4` |
| MCP07:2025 | Insufficient Authentication & Authorization | Indirecto (tienda) | Habilita | `packages/mcp/src/cli.ts:17`; `packages/mcp/test/authority.test.ts:110` «limits each production module to its declared authorities»; `packages/mcp/README.md:18`; `packages/mcp/README.md:51`; `docs/compliance/operacion-segura.md:44` |
| MCP08:2025 | Lack of Audit and Telemetry | Aplica | Cumple | `packages/mcp/test/diagnostics.test.ts:250` «rejects unavailable tools and arguments without touching traps or changing the root»; `packages/mcp/src/index.ts:80`; `packages/mcp/test/installer.test.ts:302` «records only known tool names and results when local auditing is enabled» |
| MCP09:2025 | Shadow MCP Servers | Indirecto (tienda) | Habilita | `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:38`; `packages/mcp/README.md:71`; `packages/mcp/README.md:8`; `packages/mcp/package.json:27`; `packages/mcp/package.json:48` |
| MCP10:2025 | Context Injection & Over-Sharing | Aplica | Cumple | `packages/mcp/test/diagnostics.test.ts:250` «rejects unavailable tools and arguments without touching traps or changing the root»; `packages/mcp/test/diagnostics.test.ts:89` «reports fixed package identities and separates declaration from installation»; `packages/mcp/test/diagnostics.test.ts:214` «rejects query and fragment without reflecting the supplied URL»; `packages/mcp/test/installer.test.ts:101` «applies only the selected local preview in an isolated directory»; `packages/mcp/src/webhook.ts:21` |
