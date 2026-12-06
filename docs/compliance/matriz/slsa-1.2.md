# SLSA (Supply-chain Levels for Software Artifacts) v1.2, rama releases/v1.2, commit ae7fc76215004e8fae250c877eff8919bf048e3b

> Registro de requisitos para SLSA (Supply-chain Levels for Software Artifacts).
>
> **Última actualización** · 2026-12-06 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · SLSA (Supply-chain Levels for Software Artifacts), v1.2, rama releases/v1.2, commit ae7fc76215004e8fae250c877eff8919bf048e3b.
- **Fuente** · <https://github.com/slsa-framework/slsa/tree/ae7fc76215004e8fae250c877eff8919bf048e3b/spec> (build-requirements.md d8c53cda…, source-requirements.md 3b8a86e4…, verifying-artifacts.md acdfe8f6…).
- **SHA-256** · `d8c53cda269484383aa5e11a8cbdd062039cad6e9d0c24eac7d45676eb3e36a5`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 14 |
| Habilita | 1 |
| Parcial | 3 |
| No cumple | 4 |
| No verificable | 1 |

Total de requisitos: 23.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| Build: Provenance is Unforgeable | No cumple |
| Source: Configure the SCS to control access and enforce history | Parcial |
| Source: Continuity | Parcial |
| Source: Continuous technical controls | Parcial |
| Source: Source Provenance | No cumple |
| Source: Source Verification Summary Attestations | No cumple |
| Source: Two-party review | No cumple |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| Build: Choose an appropriate build platform | Producer: choose a build platform capable of the desired SLSA Build level | Aplica | Cumple | `.github/workflows/release.yml:21`; `.github/workflows/release.yml:56` |
| Build: Distribute provenance | Producer: distribute provenance to artifact consumers (may delegate to the package ecosystem) | Aplica | Cumple | `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:21`; `docs/security/evidencia/publicacion-0.7.0.md:38`; `.github/workflows/release.yml:70` |
| Build: Follow a consistent build process | Producer: build the artifact in a consistent manner | Aplica | Cumple | `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:21`; `test/repo/operational-workflows.test.ts:51` «stages an exact tarball with limited OIDC and leaves publication to a reviewer»; `test/repo/release-gate.test.ts:43` «requires the newest green run of the actual workflow on the release SHA»; `.github/workflows/release.yml:40` |
| Build: Hosted | Build platform: all build steps run on a hosted build platform (L2) | Aplica | Cumple | `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:21`; `.github/workflows/release.yml:31`; `.github/workflows/release.yml:21`; `.github/workflows/release.yml:54` |
| Build: Isolated | Build platform: builds are isolated from one another (L3) | Aplica | No verificable | `.github/workflows/release.yml:39`; evidencia adicional en el registro de auditoría |
| Build: Provenance Exists | Build platform: provenance exists (L1) | Aplica | Cumple | `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:21` |
| Build: Provenance is Authentic | Build platform: provenance is authentic, signed by the platform (L2) | Aplica | Cumple | `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:21`; `docs/security/evidencia/publicacion-0.7.0.md:38`; `.github/workflows/release.yml:56` |
| Build: Provenance is Unforgeable | Build platform: provenance is unforgeable by tenants (L3) | Aplica | No cumple | `.github/workflows/release.yml:56`; `docs/residuos-de-auditoria.md:153` |
| Source: Choose an appropriate Source Control System | Organization: choose an SCS capable of the desired Source level | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Source: Configure the SCS to control access and enforce history | Organization: configure the SCS to control access and enforce history | Aplica | Parcial | Evidencia externa o de ejecución en el registro de auditoría. |
| Source: Continuity | SCS: controls applied continuously since a given revision (L2) | Aplica | Parcial | Evidencia externa o de ejecución en el registro de auditoría. |
| Source: Continuous technical controls | Organization: technical controls enforced continuously on protected branches (L3) | Aplica | Parcial | `test/repo/repository-security.test.ts:104` «runs a commit-pinned scanner over the full history as a required job»; evidencia adicional en el registro de auditoría |
| Source: History | SCS: preserve the change history of protected branches (L2) | Aplica | Cumple | `docs/compliance/matriz/evidencia-operativa/evidencia-publica-operacion.md:20`; evidencia adicional en el registro de auditoría |
| Source: Human readable changes | SCS: changes are presented in a human-readable form | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Source: Identity Management | SCS: actors are authenticated with strong identity (L2) | Aplica | Cumple | `.github/CODEOWNERS:4`; `docs/development/accesos-y-cuentas.md:1`; evidencia adicional en el registro de auditoría |
| Source: Protected Named References | SCS: protected named references (branches and tags) (L3) | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Source: Repositories are uniquely identifiable | SCS: repositories are uniquely identifiable | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Source: Revisions are immutable and uniquely identifiable | SCS: revisions are immutable and uniquely identifiable | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Source: Safe Expunging Process | Organization: a documented process to safely expunge content from history | Aplica | Cumple | `SECURITY.md:1`; `docs/runbooks/politica-de-llaves.md:1`; `docs/runbooks/politica-de-llaves.md:27` |
| Source: Source Provenance | SCS: generate source provenance for each revision (L3) | Aplica | No cumple | `docs/residuos-de-auditoria.md:155`; evidencia adicional en el registro de auditoría |
| Source: Source Verification Summary Attestations | SCS: issue Source VSAs for revisions | Aplica | No cumple | `docs/residuos-de-auditoria.md:154`; evidencia adicional en el registro de auditoría |
| Source: Two-party review | SCS: every change to a protected branch is reviewed by a second trusted person (L4) | Aplica | No cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| Verification: Verifying artifacts | Verifying artifacts: consumers verify provenance before use | Indirecto (tienda) | Habilita | `docs/security/evidencia/publicacion-0.7.0.md:5`; `docs/security/evidencia/publicacion-0.7.0.md:38`; `docs/runbooks/publicar-paquetes.md:96` |
