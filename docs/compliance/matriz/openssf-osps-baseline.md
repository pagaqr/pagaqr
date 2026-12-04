# OpenSSF OSPS Baseline v2026.08.28

> Registro de requisitos para OpenSSF OSPS Baseline.
>
> **Última actualización** · 2026-12-04 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · OpenSSF OSPS Baseline, v2026.08.28.
- **Fuente** · osps-baseline (OSPS-*.yaml de <https://github.com/ossf/security-baseline/tree/a26a7963f6fd098c1e82829322ec9e1196a4f294/baseline>, etiqueta v2026.08.28; la huella es la de SHA256SUMS).
- **SHA-256** · `a9a8b87504a4f9b13dd08df8f3fc275af2c8d959566de3e6bf05365acf8c54c4`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Cumple | 47 |
| Parcial | 8 |
| No cumple | 5 |
| No verificable | 2 |
| No aplica | 2 |

Total de requisitos: 64.

## Hallazgos

| Requisito | Resultado |
| --- | --- |
| OSPS-BR-02.02 | Parcial |
| OSPS-BR-04.01 | Parcial |
| OSPS-BR-06.01 | Parcial |
| OSPS-GV-01.01 | Parcial |
| OSPS-LE-02.02 | No cumple |
| OSPS-LE-03.02 | No cumple |
| OSPS-QA-02.02 | Parcial |
| OSPS-QA-06.01 | Parcial |
| OSPS-QA-07.01 | Parcial |
| OSPS-VM-04.01 | Parcial |
| OSPS-VM-04.02 | No cumple |
| OSPS-VM-05.01 | No cumple |
| OSPS-VM-05.02 | No cumple |

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| OSPS-AC-01.01 | Use MFA for Sensitive Actions. When a user attempts to read or modify a sensitive resource in the project's authoritative repository, the system MUST require the user to complete a multi-factor authentication process. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-AC-02.01 | Restrict Collaborator Permissions. When a new collaborator is added, the version control system MUST require manual permission assignment, or restrict the collaborator permissions to the lowest available privileges by default. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-AC-03.01 | Protect the Primary Branch from Accidental Modification. When a direct commit is attempted on the project's primary branch, an enforcement mechanism MUST prevent the change from being applied. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-AC-03.02 | Protect the Primary Branch from Accidental Modification. When an attempt is made to delete the project's primary branch, the version control system MUST treat this as a sensitive activity and require explicit confirmation of intent. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-AC-04.01 | Enforce Least Privilege on CI/CD Pipelines. When a CI/CD task is executed with no permissions specified, the CI/CD system MUST default the task's permissions to the lowest permissions granted in the pipeline. | Aplica | Cumple | `.github/workflows/ci.yml:9`; `.github/workflows/release.yml:13`; `.github/workflows/pey-contract.yml:4`; `.github/workflows/deploy-verify.yml:10`; `test/repo/repository-security.test.ts:277` «uses least privileges at workflow and job level»; evidencia adicional en el registro de auditoría |
| OSPS-AC-04.02 | Enforce Least Privilege on CI/CD Pipelines. When a job is assigned permissions in a CI/CD pipeline, the source code or configuration MUST only assign the minimum privileges necessary for the corresponding activity. | Aplica | Cumple | `.github/workflows/release.yml:22`; `.github/workflows/release.yml:56`; `.github/workflows/deploy-verify.yml:18`; `test/repo/repository-security.test.ts:277` «uses least privileges at workflow and job level» |
| OSPS-BR-01.01 | Prevent Untrusted Input When Building & Releasing. When a CI/CD pipeline operates on untrusted metadata, those parameters MUST be sanitized and validated prior to use in the pipeline. | Aplica | Cumple | `.github/workflows/release.yml:41`; `.github/workflows/deploy-verify.yml:1`; `tools/public-pack.ts:119`; `test/repo/repository-security.test.ts:311` «forbids pull_request_target in every workflow» |
| OSPS-BR-01.03 | Prevent Untrusted Input When Building & Releasing. When a CI/CD pipeline operates on untrusted code snapshots, it MUST prevent access to privileged CI/CD credentials and assets. | Aplica | Cumple | `.github/workflows/ci.yml:22`; `.github/workflows/pey-contract.yml:11`; `.github/workflows/release.yml:20`; `.github/workflows/release.yml:55`; `test/repo/repository-security.test.ts:311` «forbids pull_request_target in every workflow»; `test/repo/operational-workflows.test.ts:27` «keeps the real pey contract behind its dedicated reviewer environment» |
| OSPS-BR-01.04 | Prevent Untrusted Input When Building & Releasing. CI/CD pipelines which accept trusted collaborator input MUST sanitize and validate that input prior to use in the pipeline. | Aplica | Cumple | `.github/workflows/release.yml:41`; `tools/public-pack.ts:119` |
| OSPS-BR-02.01 | Assign Unique Version Identifiers. When an official release is created, that release MUST be assigned a unique version identifier. | Aplica | Cumple | `tools/public-pack.ts:119`; `docs/runbooks/publicar-paquetes.md:5`; `.changeset/config.json:1` |
| OSPS-BR-02.02 | Assign Unique Version Identifiers. When an official release is created, all assets within that release MUST be clearly associated with the release identifier or another unique identifier for the asset. | Aplica | Parcial | `.github/workflows/release.yml:46`; evidencia adicional en el registro de auditoría |
| OSPS-BR-03.01 | Use Encrypted Channels for Development & Release Activity. When the project lists a URI as an official project channel, that URI MUST be exclusively delivered using encrypted channels. | Aplica | Cumple | `SECURITY.md:9`; `README.md:4`; `packages/pagaqr/package.json:9` |
| OSPS-BR-03.02 | Use Encrypted Channels for Development & Release Activity. When the project lists a URI as an official distribution channel, that channel MUST be protected from adversary-in-the-middle attacks using cryptographically authenticated channels. | Aplica | Cumple | `.github/workflows/release.yml:62`; `.github/workflows/release.yml:69` |
| OSPS-BR-04.01 | Publish Change Log With Release. When an official release is created, that release MUST contain a descriptive log of functional and security modifications. | Aplica | Parcial | `CHANGELOG.md:238`; `CHANGELOG.md:341`; `docs/runbooks/publicar-paquetes.md:5`; `packages/pagaqr/package.json:19` |
| OSPS-BR-05.01 | Use Standardized Dependency Management Tools. When a build and release pipeline ingests dependencies, it MUST use standardized tooling where available. | Aplica | Cumple | `.github/workflows/ci.yml:30`; `.github/workflows/release.yml:40`; `package.json:6`; `pnpm-workspace.yaml:6` |
| OSPS-BR-06.01 | Include Signatures and Hashes With Release. When an official release is created, that release MUST be signed or accounted for in a signed manifest including each asset's cryptographic hashes. | Aplica | Parcial | `.github/workflows/release.yml:69`; `docs/runbooks/publicar-paquetes.md:8`; `docs/runbooks/publicar-paquetes.md:53`; `test/repo/operational-workflows.test.ts:51` «stages an exact tarball with limited OIDC and leaves publication to a reviewer» |
| OSPS-BR-07.01 | Secure Secrets and Credentials. The project MUST prevent the unintentional storage of unencrypted sensitive data, such as secrets and credentials, in the version control system. | Aplica | Cumple | `test/repo/repository-security.test.ts:104` «runs a commit-pinned scanner over the full history as a required job»; `test/repo/repository-security.test.ts:129` «finds a synthetic pey signing secret in earlier branch history»; `test/repo/repository-security.test.ts:254` «passes only staged Git content to the hook scanner and propagates its result»; evidencia adicional en el registro de auditoría |
| OSPS-BR-07.02 | Secure Secrets and Credentials. The project MUST define a policy for managing secrets and credentials used by the project. The policy should include guidelines for storing, accessing, and rotating secrets and credentials. | Aplica | Cumple | `docs/runbooks/campana-captura-pey.md:138`; `docs/runbooks/contrato-pey-real.md:45`; `packages/mcp/README.md:38`; `.github/workflows/deploy-verify.yml:41`; `docs/runbooks/politica-de-llaves.md:1` |
| OSPS-DO-01.01 | Publish User Guides for Basic Functionality. When the project has made a release, the project documentation MUST include user guides for all basic functionality. | Aplica | Cumple | `README.md:12`; `packages/pagaqr/README.md:13`; `packages/postgres/README.md:11`; `packages/checkout-react/README.md:14`; `packages/mcp/README.md:1` |
| OSPS-DO-02.01 | Provide Mechanisms for Reporting Defects. When the project has made a release, the project documentation MUST include a guide for reporting defects. | Aplica | Cumple | `SECURITY.md:6`; `README.md:64`; `SECURITY.md:66`; evidencia adicional en el registro de auditoría |
| OSPS-DO-03.01 | Publish Provenance Verification Instructions. When the project has made a release, the project documentation MUST contain instructions to verify the integrity and authenticity of the release assets. | Aplica | Cumple | `test/repo/release-proof.test.ts:9` «matches a visible package and verified provenance to its original release run»; `docs/runbooks/publicar-paquetes.md:94` |
| OSPS-DO-03.02 | Publish Provenance Verification Instructions. When the project has made a release, the project documentation MUST contain instructions to verify the expected identity of the person or process authoring the software release. | Aplica | Cumple | `.github/workflows/release.yml:55`; `docs/runbooks/publicar-paquetes.md:94`; `test/repo/release-proof.test.ts:9` «matches a visible package and verified provenance to its original release run»; evidencia adicional en el registro de auditoría |
| OSPS-DO-04.01 | Publish Support Scope and Duration. When the project has made a release, the project documentation MUST include a descriptive statement about the scope and duration of support for each release. | Aplica | Cumple | `SECURITY.md:42`; `SECURITY.md:3`; `SECURITY.md:38`; `SECURITY.md:48` |
| OSPS-DO-05.01 | Document Security Update Scope and Duration. When the project has made a release, the project documentation MUST provide a descriptive statement when releases or versions will no longer receive security updates. | Aplica | Cumple | `SECURITY.md:42` |
| OSPS-DO-06.01 | Publish Dependency Management Policy. When the project has made a release, the project documentation MUST include a description of how the project selects, obtains, and tracks its dependencies. | Aplica | Cumple | `docs/development/versiones.md:8`; `docs/development/carriles.md:46`; `docs/development/versiones.md:111`; `.github/dependabot.yml:1` |
| OSPS-DO-07.01 | Provide Instructions on How to Build From Source. The project documentation MUST include instructions on how to build the software, including required libraries, frameworks, SDKs, and dependencies. | Aplica | Cumple | `README.md:44`; `docs/development/infraestructura-ci.md:3`; `test/README.md:65` |
| OSPS-GV-01.01 | Publish Project Roles and Responsibilities. The project documentation MUST include a list of project members with access to sensitive resources. | Aplica | Parcial | `.github/CODEOWNERS:4`; `docs/development/accesos-y-cuentas.md:1`; evidencia adicional en el registro de auditoría |
| OSPS-GV-01.02 | Publish Project Roles and Responsibilities. The project documentation MUST include descriptions of the roles and responsibilities for members of the project | Aplica | Cumple | `docs/development/carriles.md:10`; `docs/runbooks/publicar-paquetes.md:46`; `docs/development/accesos-y-cuentas.md:1` |
| OSPS-GV-02.01 | Provide Public Discussion Mechanisms. The project MUST have one or more mechanisms for public discussions about proposed changes and usage obstacles. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-GV-03.01 | Publish Contribution Guide. The project documentation MUST include an explanation of the contribution process, or clearly state that public contributions are not accepted | Aplica | Cumple | `CONTRIBUTING.md:1` |
| OSPS-GV-03.02 | Publish Contribution Guide. The project documentation MUST include a guide for code contributors that includes requirements for acceptable contributions. | Aplica | Cumple | `CONTRIBUTING.md:11`; `test/README.md:79` |
| OSPS-GV-04.01 | Require Formal Review of Permission Grants. The project documentation MUST have a policy that code collaborators are reviewed prior to granting escalated permissions to sensitive resources. | Aplica | Cumple | `CONTRIBUTING.md:1`; `docs/development/accesos-y-cuentas.md:1`; `docs/development/accesos-y-cuentas.md:18`; evidencia adicional en el registro de auditoría |
| OSPS-LE-01.01 | Require Code Contributors to Assert Right to Commit. The version control system MUST require all code contributors to assert that they are legally authorized to make the associated contributions on every commit. | Aplica | Cumple | `CONTRIBUTING.md:20`; `test/repo/supply-chain-gates.test.ts:56` «makes the required lint job verify the DCO across the pull request range»; evidencia adicional en el registro de auditoría |
| OSPS-LE-02.01 | Ensure Project Licenses are Fully Open Source. The license for the source code MUST meet the OSI Open Source Definition or the FSF Free Software Definition. | Aplica | Cumple | `LICENSE:1`; `package.json:5`; `packages/pagaqr/package.json:6` |
| OSPS-LE-02.02 | Ensure Project Licenses are Fully Open Source. The license for the released software assets MUST meet the OSI Open Source Definition or the FSF Free Software Definition. | Aplica | No cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-LE-03.01 | Maintain and Release Licenses in a Well Known Location. The license for the source code MUST be maintained in the corresponding repository's LICENSE file, COPYING file, LICENSES/ directory, or LICENSE/ directory. | Aplica | Cumple | `LICENSE:1` |
| OSPS-LE-03.02 | Maintain and Release Licenses in a Well Known Location. The license for the released software assets MUST be included in the released source code, or in a LICENSE file, COPYING file, or LICENSE/ directory alongside the corresponding release assets. | Aplica | No cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-QA-01.01 | Publish Source Code and Change History. The project's source code repository MUST be publicly readable at a static URL. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-QA-01.02 | Publish Source Code and Change History. The version control system MUST contain a publicly readable record of all changes made, who made the changes, and when the changes were made. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-QA-02.01 | Publish Software Dependencies. When the package management system supports it, the source code repository MUST contain a dependency list that accounts for the direct language dependencies. | Aplica | Cumple | `package.json:21`; `packages/pagaqr/package.json:61`; `pnpm-lock.yaml:1` |
| OSPS-QA-02.02 | Publish Software Dependencies. When the project has made a release, all compiled released software assets MUST be delivered with a software bill of materials. | Aplica | Parcial | `packages/pagaqr/package.json:19`; `tools/package-sbom.mjs:19`; `tools/tarball-smoke/test/integration/installed-shop.test.ts:69` «loads the SDK and Check from installed tarballs only»; evidencia adicional en el registro de auditoría |
| OSPS-QA-03.01 | Address Pass/Fail Checks Before Accepting Changes. When a commit is made to the primary branch, any automated status checks for commits MUST pass or be manually bypassed. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-QA-04.01 | Enforce Security Requirements on All Codebases. Projects with multiple repositories MUST document a list of codebases that are part of the project. | No aplica | No aplica | Fuera del alcance evaluado. |
| OSPS-QA-04.02 | Enforce Security Requirements on All Codebases. When the project has made a release comprising multiple source code repositories, all subprojects MUST enforce security requirements that are as strict or stricter than the primary codebase. | No aplica | No aplica | Fuera del alcance evaluado. |
| OSPS-QA-05.01 | Prevent Executables in the Codebase. The version control system MUST NOT contain generated executable artifacts. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-QA-05.02 | Prevent Executables in the Codebase. The version control system MUST NOT contain unreviewable binary artifacts. | Aplica | Cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-QA-06.01 | Use Automated Testing in CI/CD Pipelines. Prior to a commit being accepted, the project's CI/CD pipelines MUST run at least one automated test suite to ensure the changes meet expectations. | Aplica | Parcial | `.github/workflows/ci.yml:53`; evidencia adicional en el registro de auditoría |
| OSPS-QA-06.02 | Use Automated Testing in CI/CD Pipelines. The project documentation MUST clearly document when and how tests are run. | Aplica | Cumple | `test/README.md:52`; `CLAUDE.md:19` |
| OSPS-QA-06.03 | Use Automated Testing in CI/CD Pipelines. The project documentation MUST include a policy that all major changes to the software produced by the project should add or update tests of the functionality in an automated test suite. | Aplica | Cumple | `CONTRIBUTING.md:14`; `test/README.md:79` |
| OSPS-QA-07.01 | Require Merge Approvals. When a commit is made to the primary branch, the project's version control system MUST require at least one non-author human approval of the changes before merging. | Aplica | Parcial | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-SA-01.01 | Publish Design Descriptions of System Actors and Actions. When the project has made a release, the project documentation MUST include design documentation demonstrating all actions and actors within the system. | Aplica | Cumple | `docs/architecture.md:25`; `docs/architecture.md:129` |
| OSPS-SA-02.01 | Publish External Interface Descriptions. When the project has made a release, the project documentation MUST include descriptions of all external software interfaces of the released software assets. | Aplica | Cumple | `docs/architecture.md:215`; `docs/env-reference.md:10`; `packages/pagaqr/README.md:118`; `packages/mcp/README.md:13`; `packages/check/README.md:13` |
| OSPS-SA-03.01 | Maintain a Project Security Assessment. When the project has made a release, the project MUST perform a security assessment to understand the most likely and impactful potential security problems that could occur within the software. | Aplica | Cumple | `docs/residuos-de-auditoria.md:1`; `docs/security/modelo-de-amenazas.md:3`; `docs/residuos-de-auditoria.md:24`; evidencia adicional en el registro de auditoría |
| OSPS-SA-03.02 | Maintain a Project Security Assessment. When the project has made a release, the project MUST perform a threat modeling and attack surface analysis to understand and protect against attacks on critical code paths, functions, and interactions within the system. | Aplica | Cumple | `docs/security/modelo-de-amenazas.md:3`; `docs/residuos-de-auditoria.md:24`; evidencia adicional en el registro de auditoría |
| OSPS-VM-01.01 | Publish Coordinated Vulnerability Disclosure Policy. The project documentation MUST include a policy for coordinated vulnerability disclosure (CVD), with a clear timeframe for response. | Aplica | Cumple | `SECURITY.md:6`; `SECURITY.md:3`; `SECURITY.md:38` |
| OSPS-VM-02.01 | Publish Contacts and Process for Reporting Vulnerabilities.. The project documentation MUST contain security contacts. | Aplica | Cumple | `SECURITY.md:8`; `test/repo/repository-security.test.ts:322` «directs vulnerability reports to the private repository advisory» |
| OSPS-VM-03.01 | Maintain Private Vulnerability Reporting Process. The project documentation MUST provide a means for private vulnerability reporting directly to the security contacts within the project. | Aplica | Cumple | `SECURITY.md:8`; evidencia adicional en el registro de auditoría |
| OSPS-VM-04.01 | Publish Discovered Vulnerabilities. The project documentation MUST publicly publish data about discovered vulnerabilities. | Aplica | Parcial | `SECURITY.md:1`; `SECURITY.md:3`; `SECURITY.md:38`; evidencia adicional en el registro de auditoría |
| OSPS-VM-04.02 | Publish Discovered Vulnerabilities. Any vulnerabilities in the software components not affecting the project MUST be accounted for in a VEX document, augmenting the vulnerability report with non-exploitability details. | Aplica | No cumple | Evidencia externa o de ejecución en el registro de auditoría. |
| OSPS-VM-05.01 | Publish and Enforce a Dependency Remediation Policy. The project documentation MUST include a policy that defines a threshold for remediation of SCA findings related to vulnerabilities and licenses. | Aplica | No cumple | `docs/development/versiones.md:8`; `docs/development/versiones.md:111` |
| OSPS-VM-05.02 | Publish and Enforce a Dependency Remediation Policy. The project documentation MUST include a policy to address SCA violations prior to any release. | Aplica | No cumple | `.github/workflows/release.yml:29` |
| OSPS-VM-05.03 | Publish and Enforce a Dependency Remediation Policy. All changes to the project's codebase MUST be automatically evaluated against a documented policy for malicious dependencies and known vulnerabilities in dependencies, then blocked in the event of violations, except when declared and suppressed as non-exploitable. | Aplica | No verificable | `test/repo/workspace-security.test.ts:56` «allows payment dependencies only from real workspace packages»; `test/repo/workspace-security.test.ts:43` «pins both supply-chain settings in the workspace»; `docs/development/versiones.md:111`; `test/repo/workspace-security.test.ts:113` «resolves the Markdown math renderer to a patched version»; `test/repo/supply-chain-gates.test.ts:39` «audits both runtime and development dependencies before integration and publication»; `docs/residuos-de-auditoria.md:205`; evidencia adicional en el registro de auditoría |
| OSPS-VM-06.01 | Publish and Enforce an Application Security Testing Policy. The project documentation MUST include a policy that defines a threshold for remediation of SAST findings. | Aplica | Cumple | `docs/development/infraestructura-ci.md:110`; `.github/workflows/codeql.yml:31` |
| OSPS-VM-06.02 | Publish and Enforce an Application Security Testing Policy. All changes to the project's codebase MUST be automatically evaluated against a documented policy for security weaknesses and blocked in the event of violations except when declared and suppressed as non-exploitable. | Aplica | No verificable | `.github/workflows/ci.yml:31`; `eslint.config.ts:9`; `test/repo/supply-chain-gates.test.ts:75` «runs CodeQL for main and pull requests and gates the same release SHA»; `.github/workflows/codeql.yml:31`; `docs/development/infraestructura-ci.md:110`; `docs/residuos-de-auditoria.md:177`; evidencia adicional en el registro de auditoría |
