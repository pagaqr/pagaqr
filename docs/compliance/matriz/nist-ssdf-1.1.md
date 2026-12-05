# NIST SSDF (SP 800-218) 1.1 (2022-02-03)

> Registro de requisitos para NIST SSDF (SP 800-218).
>
> **Última actualización** · 2026-12-04 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · NIST SSDF (SP 800-218), 1.1 (2022-02-03).
- **Fuente** · nist.sp.800-218.ssdf-table.xlsx (<https://csrc.nist.gov/files/pubs/sp/800/218/final/docs/nist.sp.800-218.ssdf-table.xlsx>).
- **SHA-256** · `f5729c4c6c792cbf6cfbea74eee7cc84c579b2109006fe3cbfa8934eb460bd55`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 32 |
| Parcial | 9 |
| Habilita en parte | 1 |

Total de requisitos: 42.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| PO.1.3 | Habilita en parte |
| PO.2.2 | Parcial |
| PO.4.2 | Parcial |
| PO.5.1 | Parcial |
| PO.5.2 | Parcial |
| PS.2.1 | Parcial |
| PS.3.1 | Parcial |
| PS.3.2 | Parcial |
| PW.2.1 | Parcial |
| PW.7.2 | Parcial |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| PO.1.1 | Identify and document all security requirements for the organization’s software development infrastructures and processes, and maintain the requirements over time. | Aplica | Cumple | `CLAUDE.md:5`; `docs/development/versiones.md:94`; `docs/runbooks/publicar-paquetes.md:44`; `docs/runbooks/contrato-pey-real.md:3`; `test/repo/repository-security.test.ts:277` «uses least privileges at workflow and job level»; `docs/security/modelo-de-amenazas.md:3`; `docs/residuos-de-auditoria.md:24` |
| PO.1.2 | Identify and document all security requirements for organization-developed software to meet, and maintain the requirements over time. | Aplica | Cumple | `README.md:19`; `CONTRIBUTING.md:16`; `packages/pagaqr/README.md:154`; `docs/architecture.md:164`; `docs/compliance/inventario-de-datos.md:3`; `docs/compliance/inventario-de-datos.md:30` |
| PO.1.3 | Communicate requirements to all third parties who will provide commercial software components to the organization for reuse by the organization’s own software. [Formerly PW.3.1] | Indirecto (tienda) | Habilita en parte | `packages/pagaqr/README.md:154`; `SECURITY.md:35`; `docs/architecture.md:31`; `docs/compliance/responsabilidad-compartida.md:1`; `docs/compliance/responsabilidad-compartida.md:85` |
| PO.2.1 | Create new roles and alter responsibilities for existing roles as needed to encompass all parts of the SDLC. Periodically review and maintain the defined roles and responsibilities, updating them as needed. | Aplica | Cumple | `docs/development/carriles.md:10`; `.github/CODEOWNERS:4`; `docs/runbooks/publicar-paquetes.md:46`; `docs/runbooks/contrato-pey-real.md:3`; `docs/development/accesos-y-cuentas.md:1` |
| PO.2.2 | Provide role-based training for all personnel with responsibilities that contribute to secure development. Periodically review personnel proficiency and role-based training, and update the training as needed. | Aplica | Parcial | `CONTRIBUTING.md:5`; `test/testing-guidelines.md:1`; `CLAUDE.md:41` |
| PO.2.3 | Obtain upper management or authorizing official commitment to secure development, and convey that commitment to all with development-related roles and responsibilities. | Aplica | Cumple | `CONTRIBUTING.md:7`; `CONTRIBUTING.md:16`; `README.md:19`; `.github/CODEOWNERS:1` |
| PO.3.1 | Specify which tools or tool types must or should be included in each toolchain to mitigate identified risks, as well as how the toolchain components are to be integrated with each other. | Aplica | Cumple | `docs/development/versiones.md:16`; `docs/development/versiones.md:94`; `CLAUDE.md:19`; `.github/workflows/ci.yml:15`; `docs/decisions/0003-fronteras-con-dependency-cruiser.md:1`; `package.json:19` |
| PO.3.2 | Follow recommended security practices to deploy, operate, and maintain tools and toolchains. | Aplica | Cumple | `.github/workflows/release.yml:26`; `.github/workflows/ci.yml:22`; `docs/residuos-de-auditoria.md:77`; `test/repo/operational-workflows.test.ts:101` «pins actions by commit in workflows with secrets or OIDC»; `docs/security/gestion-de-riesgos.md:80`; `test/repo/supply-chain-gates.test.ts:27` «pins every external action in the repository workflows»; `test/repo/supply-chain-gates.test.ts:39` «audits both runtime and development dependencies before integration and publication»; evidencia adicional en el registro de auditoría |
| PO.3.3 | Configure tools to generate artifacts of their support of secure software development practices as defined by the organization. | Aplica | Cumple | `.github/workflows/ci.yml:89`; `.github/workflows/ci.yml:222`; `tools/public-pack.ts:130`; `test/repo/ci-required-gate.test.ts:111` «rejects results from a different commit»; `test/repo/ci-required-gate.test.ts:204` «rejects missing, failed, cancelled or skipped jobs before any green result» |
| PO.4.1 | Define criteria for software security checks and track throughout the SDLC. | Aplica | Cumple | `packages/check/README.md:18`; `test/README.md:79`; `.github/workflows/ci.yml:222`; `test/repo/ci-required-gate.test.ts:204` «rejects missing, failed, cancelled or skipped jobs before any green result» |
| PO.4.2 | Implement processes, mechanisms, etc. to gather and safeguard the necessary information in support of the criteria. | Aplica | Parcial | `.github/workflows/ci.yml:89`; `docs/residuos-de-auditoria.md:3`; `test/repo/ci-required-gate.test.ts:111` «rejects results from a different commit» |
| PO.5.1 | Separate and protect each environment involved in software development. | Aplica | Parcial | `docs/runbooks/contrato-pey-real.md:8`; `docs/runbooks/publicar-paquetes.md:48`; `.github/workflows/ci.yml:87`; evidencia adicional en el registro de auditoría |
| PO.5.2 | Secure and harden development endpoints (i.e., endpoints for software designers, developers, testers, builders, etc.) to perform development-related tasks using a risk-based approach. | Aplica | Parcial | `.githooks/pre-commit:1`; `SECURITY.md:21`; `packages/mcp/README.md:38`; evidencia adicional en el registro de auditoría |
| PS.1.1 | Store all forms of code – including source code, executable code, and configuration-as-code – based on the principle of least privilege so that only authorized personnel, tools, services, etc. have access. | Aplica | Cumple | `.github/CODEOWNERS:4`; evidencia adicional en el registro de auditoría |
| PS.2.1 | Make software integrity verification information available to software acquirers. | Aplica | Parcial | `.github/workflows/release.yml:69`; `packages/pagaqr/package.json:72`; `tools/public-pack.ts:68`; `docs/runbooks/publicar-paquetes.md:8`; `docs/runbooks/publicar-paquetes.md:53`; `test/repo/operational-workflows.test.ts:51` «stages an exact tarball with limited OIDC and leaves publication to a reviewer»; evidencia adicional en el registro de auditoría |
| PS.3.1 | Securely archive the necessary files and supporting data (e.g., integrity verification information, provenance data) to be retained for each software release. | Aplica | Parcial | `.github/workflows/release.yml:46`; `.github/workflows/release.yml:69`; evidencia adicional en el registro de auditoría |
| PS.3.2 | Collect, safeguard, maintain, and share provenance data for all components of each software release (e.g., in a software bill of materials [SBOM]). | Aplica | Parcial | `.github/workflows/release.yml:70`; `packages/pagaqr/package.json:72`; evidencia adicional en el registro de auditoría |
| PW.1.1 | Use forms of risk modeling – such as threat modeling, attack modeling, or attack surface mapping – to help assess the security risk for the software. | Aplica | Cumple | `docs/architecture.md:25`; `docs/architecture.md:164`; `docs/security/modelo-de-amenazas.md:3`; `docs/residuos-de-auditoria.md:24`; evidencia adicional en el registro de auditoría |
| PW.1.2 | Track and maintain the software’s security requirements, risks, and design decisions. | Aplica | Cumple | `docs/decisions/README.md:103`; `docs/residuos-de-auditoria.md:7`; `docs/residuos-de-auditoria.md:20`; `.github/workflows/ci.yml:32`; `docs/residuos-de-auditoria.md:29`; `packages/pagaqr/package.json:72`; `docs/security/modelo-de-amenazas.md:3`; `docs/residuos-de-auditoria.md:24` |
| PW.1.3 | Where appropriate, build in support for using standardized security features and services (e.g., enabling software to integrate with existing log management, identity management, access control, and vulnerability management systems) instead of creating proprietary implementations of security features and services. [Formerly PW.4.3] | Aplica | Cumple | `packages/pagaqr/src/adapters/fetch/index.ts:2`; `packages/pagaqr/src/adapters/fetch/index.ts:35`; `packages/pagaqr/package.json:61`; `packages/pagaqr/test/integration/notice-receiver.test.ts:24` «verifies the signature over the raw bytes»; `packages/pagaqr/test/integration/notice-receiver.test.ts:29` «accepts a signature from any secret of the rotation list» |
| PW.2.1 | Have 1) a qualified person (or people) who were not involved with the design and/or 2) automated processes instantiated in the toolchain review the software design to confirm and enforce that it meets all of the security requirements and satisfactorily addresses the identified risk information. | Aplica | Parcial | `docs/decisions/0003-fronteras-con-dependency-cruiser.md:1`; `tools/arch-mutants/test/apis-prohibidas.test.ts:56` «the core rejects fetch, process and Date»; `docs/development/carriles.md:54`; evidencia adicional en el registro de auditoría |
| PW.4.1 | Acquire and maintain well-secured software components (e.g., software libraries, modules, middleware, frameworks) from commercial, open-source, and other third-party developers for use by the organization’s software. | Aplica | Cumple | `pnpm-workspace.yaml:6`; `pnpm-workspace.yaml:61`; `docs/development/versiones.md:8`; `.github/dependabot.yml:3`; `test/repo/workspace-security.test.ts:43` «pins both supply-chain settings in the workspace»; `test/repo/workspace-security.test.ts:56` «allows payment dependencies only from real workspace packages» |
| PW.4.2 | Create and maintain well-secured software components in-house following SDLC processes to meet common internal software development needs that cannot be better met by third-party software components. | Aplica | Cumple | `docs/decisions/0001-arquitectura-hexagonal-con-nucleo-funcional.md:31`; `test/README.md:10`; `CONTRIBUTING.md:14`; `packages/check/README.md:1` |
| PW.4.4 | Verify that acquired commercial, open-source, and all other third-party software components comply with the requirements, as defined by the organization, throughout their life cycles. | Aplica | Cumple | `.github/dependabot.yml:1`; `tools/tarball-smoke/README.md:16`; `.github/workflows/ci.yml:30`; `test/repo/workspace-security.test.ts:113` «resolves the Markdown math renderer to a patched version»; `test/repo/supply-chain-gates.test.ts:39` «audits both runtime and development dependencies before integration and publication»; `.github/workflows/release.yml:49`; evidencia adicional en el registro de auditoría |
| PW.5.1 | Follow all secure coding practices that are appropriate to the development languages and environment to meet the organization’s requirements. | Aplica | Cumple | `tsconfig.base.json:8`; `eslint.config.ts:9`; `eslint.config.ts:26`; `CLAUDE.md:45`; `docs/architecture.md:318`; `tools/arch-mutants/test/apis-prohibidas.test.ts:37` «the core does not reach fetch or Date through globalThis» |
| PW.6.1 | Use compiler, interpreter, and build tools that offer features to improve executable security. | Aplica | Cumple | `tsconfig.base.json:8`; `packages/pagaqr/tsconfig.core.json:1`; `docs/architecture.md:322`; `tools/arch-mutants/test/apis-prohibidas.test.ts:52` «the isolated core type-check does not know fetch» |
| PW.6.2 | Determine which compiler, interpreter, and build tool features should be used and how each should be configured, then implement and use the approved configurations. | Aplica | Cumple | `package.json:13`; `.github/workflows/ci.yml:36`; `.github/workflows/ci.yml:183`; `test/repo/ci.test.ts:44` «the CI runs lint, typecheck, tests and architecture as separate jobs»; `test/repo/ci.test.ts:113` «pnpm verify runs the same checks as the CI» |
| PW.7.1 | Determine whether code review (a person looks directly at the code to find issues) and/or code analysis (tools are used to find issues in code, either in a fully automated way or in conjunction with a person) should be used, as defined by the organization. | Aplica | Cumple | `.github/CODEOWNERS:1`; `CONTRIBUTING.md:18`; `.github/workflows/ci.yml:31`; `.github/workflows/ci.yml:198`; evidencia adicional en el registro de auditoría |
| PW.7.2 | Perform the code review and/or code analysis based on the organization’s secure coding standards, and record and triage all discovered issues and recommended remediations in the development team’s workflow or issue tracking system. | Aplica | Parcial | `docs/residuos-de-auditoria.md:11`; evidencia adicional en el registro de auditoría |
| PW.8.1 | Determine whether executable code testing should be performed to find vulnerabilities not identified by previous reviews, analysis, or testing and, if so, which types of testing should be used. | Aplica | Cumple | `test/README.md:10`; `test/README.md:21`; `packages/check/README.md:13`; `.github/workflows/ci.yml:97`; `.github/workflows/ci.yml:132` |
| PW.8.2 | Scope the testing, design the tests, perform the testing, and document the results, including recording and triaging all discovered issues and recommended remediations in the development team’s workflow or issue tracking system. | Aplica | Cumple | `.github/workflows/ci.yml:89`; `test/repo/ci-required-gate.test.ts:204` «rejects missing, failed, cancelled or skipped jobs before any green result»; `test/repo/ci-required-gate.test.ts:218` «rejects a missing or repeated battery, no executed case and a displaced worker budget»; `docs/residuos-de-auditoria.md:59`; evidencia adicional en el registro de auditoría |
| PW.9.1 | Define a secure baseline by determining how to configure each setting that has an effect on security or a security-related setting so that the default settings are secure and do not weaken the security functions provided by the platform, network infrastructure, or services. | Aplica | Cumple | `packages/pagaqr/src/core/config.ts:47`; `packages/pagaqr/src/core/config.ts:86`; `packages/pagaqr/test/unit/config.test.ts:156` «refuses any key it does not know, so a skip flag cannot exist»; `packages/pagaqr/test/unit/config.test.ts:71` «production only talks to the gateway's official URL» |
| PW.9.2 | Implement the default settings (or groups of default settings, if applicable), and document each setting for software administrators. | Aplica | Cumple | `docs/env-reference.md:23`; `packages/pagaqr/src/core/config.ts:47`; `packages/pagaqr/test/unit/config.test.ts:129` «reports every violation at once» |
| RV.1.1 | Gather information from software acquirers, users, and public sources on potential vulnerabilities in the software and third-party components that the software uses, and investigate all credible reports. | Aplica | Cumple | `SECURITY.md:6`; evidencia adicional en el registro de auditoría |
| RV.1.2 | Review, analyze, and/or test the software’s code to identify or confirm the presence of previously undetected vulnerabilities. | Aplica | Cumple | `docs/residuos-de-auditoria.md:59`; `test/README.md:12`; `.github/workflows/ci.yml:31`; `.github/workflows/ci.yml:198` |
| RV.1.3 | Have a policy that addresses vulnerability disclosure and remediation, and implement the roles, responsibilities, and processes needed to support that policy. | Aplica | Cumple | `SECURITY.md:6`; `SECURITY.md:42`; `SECURITY.md:3`; `SECURITY.md:38`; `docs/security/revision-de-controles.md:17`; `docs/compliance/controles-de-la-demo.md:162`; `packages/postgres/test/integration/recovery-drill.test.ts:14` «contains a synthetic payment incident and verifies recovery before reopening»; `docs/runbooks/respuesta-a-incidentes.md:46`; evidencia adicional en el registro de auditoría |
| RV.2.1 | Analyze each vulnerability to gather sufficient information about risk to plan its remediation or other risk response. | Aplica | Cumple | `docs/residuos-de-auditoria.md:3`; `docs/residuos-de-auditoria.md:13`; `SECURITY.md:18`; `SECURITY.md:3`; `SECURITY.md:38`; `docs/security/revision-de-controles.md:17`; `SECURITY.md:19` |
| RV.2.2 | Plan and implement risk responses for vulnerabilities. | Aplica | Cumple | `docs/residuos-de-auditoria.md:13`; `docs/residuos-de-auditoria.md:59`; `CHANGELOG.md:238` |
| RV.3.1 | Analyze identified vulnerabilities to determine their root causes. | Aplica | Cumple | `docs/residuos-de-auditoria.md:41`; `docs/residuos-de-auditoria.md:102`; `docs/runbooks/respuesta-a-incidentes.md:1`; `docs/runbooks/respuesta-a-incidentes.md:46`; `docs/security/revision-de-controles.md:17` |
| RV.3.2 | Analyze the root causes over time to identify patterns, such as a particular secure coding practice not being followed consistently. | Aplica | Cumple | `docs/residuos-de-auditoria.md:93`; `docs/residuos-de-auditoria.md:104`; `docs/runbooks/respuesta-a-incidentes.md:1`; `docs/runbooks/respuesta-a-incidentes.md:46`; `docs/security/revision-de-controles.md:17` |
| RV.3.3 | Review the software for similar vulnerabilities to eradicate a class of vulnerabilities, and proactively fix them rather than waiting for external reports. | Aplica | Cumple | `tools/arch-mutants/test/apis-prohibidas.test.ts:37` «the core does not reach fetch or Date through globalThis»; `tools/arch-mutants/test/fronteras.test.ts:76` «rejects app reaching adapters through the package barrel»; `docs/residuos-de-auditoria.md:86` |
| RV.3.4 | Review the SDLC process, and update it if appropriate to prevent (or reduce the likelihood of) the root cause recurring in updates to the software or in new software that is created. | Aplica | Cumple | `docs/residuos-de-auditoria.md:102`; `docs/development/infraestructura-ci.md:23`; `CONTRIBUTING.md:14`; `test/README.md:79` |
