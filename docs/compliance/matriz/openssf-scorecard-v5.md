# OpenSSF Scorecard v5.7.0 (2026-11-19)

> Registro de requisitos para OpenSSF Scorecard.
>
> **Última actualización** · 2026-12-06 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · OpenSSF Scorecard, v5.7.0 (2026-11-19).
- **Fuente** · <https://raw.githubusercontent.com/ossf/scorecard/v5.7.0/docs/checks/internal/checks.yaml>; resultado JSON de la corrida en el scratchpad de Secundario.
- **SHA-256** · Fuente citada por URL y versión.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 14 |
| Parcial | 2 |
| No cumple | 4 |

Total de requisitos: 20.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| Branch-Protection | Parcial |
| CII-Best-Practices | No cumple |
| Code-Review | No cumple |
| Contributors | No cumple |
| Maintained | No cumple |
| Signed-Releases | Parcial |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| Binary-Artifacts | Determines if the project has generated executable (binary) artifacts in the source repository. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Branch-Protection | Determines if the default and release branches are protected with GitHub's branch protection settings. | Aplica | Parcial | Evidencia externa o de ejecución en el registro de auditoría. |
| CI-Tests | Determines if the project runs tests before pull requests are merged. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| CII-Best-Practices | Determines if the project has an OpenSSF (formerly CII) Best Practices Badge. | Aplica | No cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Code-Review | Determines if the project requires human code review before pull requests (aka merge requests) are merged. | Aplica | No cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Contributors | Determines if the project has a set of contributors from multiple organizations (e.g., companies). | Aplica | No cumple | `docs/residuos-de-auditoria.md:151`; evidencia adicional en el registro de auditoría |
| Dangerous-Workflow | Determines if the project's GitHub Action workflows avoid dangerous patterns. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Dependency-Update-Tool | Determines if the project uses a dependency update tool. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Fuzzing | Determines if the project uses fuzzing. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| License | Determines if the project has defined a license. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Maintained | Determines if the project is "actively maintained". | Aplica | No cumple | `docs/residuos-de-auditoria.md:152`; evidencia adicional en el registro de auditoría |
| Packaging | Determines if the project is published as a package that others can easily download, install, easily update, and uninstall. | Aplica | Cumple | `docs/security/evidencia/publicacion-0.7.0.md:72`; `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:38`; `docs/security/evidencia/publicacion-0.7.0.md:64`; evidencia adicional en el registro de auditoría |
| Pinned-Dependencies | Determines if the project has declared and pinned the dependencies of its build process. | Aplica | Cumple | `test/repo/supply-chain-gates.test.ts:27` «pins every external action in the repository workflows»; evidencia adicional en el registro de auditoría |
| SAST | Determines if the project uses static code analysis. | Aplica | Cumple | `test/repo/supply-chain-gates.test.ts:75` «runs CodeQL for main and pull requests and gates the same release SHA»; `.github/workflows/codeql.yml:31`; `docs/development/infraestructura-ci.md:110` |
| SBOM | Determines if the project maintains a Software Bill of Materials. | Aplica | Cumple | `docs/compliance/matriz/evidencia-operativa/evidencia-publica-operacion.md:7`; evidencia adicional en el registro de auditoría |
| Security-Policy | Determines if the project has published a security policy. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Signed-Releases | Determines if the project cryptographically signs release artifacts. | Aplica | Parcial | `docs/security/evidencia/publicacion-0.7.0.md:72`; `docs/security/evidencia/publicacion-0.7.0.md:21`; `docs/security/evidencia/publicacion-0.7.0.md:64` |
| Token-Permissions | Determines if the project's workflows follow the principle of least privilege. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Vulnerabilities | Determines if the project has open, known unfixed vulnerabilities. | Aplica | Cumple | `test/repo/workspace-security.test.ts:113` «resolves the Markdown math renderer to a patched version»; `docs/residuos-de-auditoria.md:206`; `docs/compliance/matriz/evidencia-operativa/evidencia-publica-operacion.md:7`; evidencia adicional en el registro de auditoría |
| Webhooks | This check validates if the webhook defined in the repository has a token configured. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
