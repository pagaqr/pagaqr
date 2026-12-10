# OWASP Top 10 for Agentic Applications 2026 (Version 2026, December 2025; publicada 2025-12-09)

> Registro de requisitos para OWASP Top 10 for Agentic Applications.
>
> **Última actualización** · 2026-12-06 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · OWASP Top 10 for Agentic Applications, 2026 (Version 2026, December 2025; publicada 2025-12-09).
- **Fuente** · <https://genai.owasp.org/download/52117/>.
- **SHA-256** · Fuente citada por URL y versión.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 4 |
| Parcial | 6 |

Total de requisitos: 10.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| ASI01 | Parcial |
| ASI03 | Parcial |
| ASI05 | Parcial |
| ASI06 | Parcial |
| ASI07 | Parcial |
| ASI10 | Parcial |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| ASI01 | Agent Goal Hijack | Aplica | Parcial | `packages/mcp/test/diagnostics.test.ts:89` «reports fixed package identities and separates declaration from installation»; `packages/mcp/test/diagnostics.test.ts:250` «rejects unavailable tools and arguments without touching traps or changing the root»; `.github/CODEOWNERS:4`; evidencia adicional en el registro de auditoría |
| ASI02 | Tool Misuse and Exploitation | Aplica | Cumple | `packages/mcp/src/index.ts:9`; `packages/mcp/src/index.ts:53`; `packages/mcp/src/index.ts:83`; `packages/mcp/test/diagnostics.test.ts:243` «advertises the complete read-only tool snapshot»; `packages/mcp/test/installer.test.ts:233` «captures the installer tool surface in its own snapshot»; `packages/mcp/test/installer.test.ts:215` «rejects extra arguments or absent write authority and preserves a linked directory»; `packages/mcp/test/installer.test.ts:101` «applies only the selected local preview in an isolated directory»; `packages/mcp/test/diagnostics.test.ts:250` «rejects unavailable tools and arguments without touching traps or changing the root» |
| ASI03 | Identity and Privilege Abuse | Aplica | Parcial | `packages/mcp/src/index.ts:94`; `packages/mcp/test/capture.test.ts:9` «packages the human capture separately from the MCP server»; `packages/mcp/README.md:18`; evidencia adicional en el registro de auditoría |
| ASI04 | Agentic Supply Chain Vulnerabilities | Aplica | Cumple | `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:21`; `docs/security/evidencia/publicacion-0.7.0.md:55`; `pnpm-workspace.yaml:14`; `pnpm-workspace.yaml:61`; `packages/mcp/package.json:48`; `.github/workflows/release.yml:70`; `.github/workflows/ci.yml:22`; `AGENTS.md:3`; `.github/CODEOWNERS:4` |
| ASI05 | Unexpected Code Execution (RCE) | Aplica | Parcial | `packages/mcp/test/authority.test.ts:110` «limits each production module to its declared authorities»; `packages/mcp/src/capture-store.ts:49`; `packages/mcp/src/template.ts:20`; `packages/mcp/src/template.ts:93`; `packages/mcp/test/installer.test.ts:215` «rejects extra arguments or absent write authority and preserves a linked directory»; `packages/mcp/test/generated-store.test.ts:202` «builds the installed template and pays through the generated routes»; `packages/mcp/test/installer-io.test.ts:63` «removes its partial generation on a write failure and permits a retry»; `CLAUDE.md:14`; evidencia adicional en el registro de auditoría |
| ASI06 | Memory & Context Poisoning | Aplica | Parcial | `CLAUDE.md:3`; `AGENTS.md:3`; `.github/CODEOWNERS:4`; evidencia adicional en el registro de auditoría |
| ASI07 | Insecure Inter-Agent Communication | Aplica | Parcial | `packages/mcp/src/cli.ts:17`; `.github/workflows/ci.yml:298`; evidencia adicional en el registro de auditoría |
| ASI08 | Cascading Failures | Aplica | Cumple | `.github/workflows/release.yml:29`; `tools/deploy-verify.ts:63`; `.github/workflows/ci.yml:298`; `packages/mcp/test/installer-io.test.ts:63` «removes its partial generation on a write failure and permits a retry»; `packages/mcp/test/diagnostics.test.ts:132` «distinguishes missing metadata from invalid, oversized and non-regular files» |
| ASI09 | Human-Agent Trust Exploitation | Aplica | Cumple | `packages/mcp/test/capture.test.ts:13` «offers the local capture without reflecting a chat canary»; `packages/mcp/test/local-terminal.test.ts:110` «requires a local terminal and keeps the canary out of both CLI streams»; `packages/mcp/test/installer.test.ts:57` «lists the local preview without claiming published recipes»; `packages/mcp/src/index.ts:53`; `packages/mcp/README.md:38` |
| ASI10 | Rogue Agents | Aplica | Parcial | `CLAUDE.md:14`; evidencia adicional en el registro de auditoría |
