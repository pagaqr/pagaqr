# Código Penal Federal Texto con última reforma DOF 2026-11-13

> Registro de requisitos para Código Penal Federal.
>
> **Última actualización** · 2026-12-04 · Generado a partir del registro de auditoría.

La matriz documenta resultados por requisito. Su alcance es el registro de auditoría del proyecto.

## Contenido

1. [Criterio y alcance](#criterio-y-alcance)
1. [Resumen](#resumen)
1. [Hallazgos](#hallazgos)
1. [Matriz](#matriz)

## Criterio y alcance

- **Marco y versión** · Código Penal Federal, Texto con última reforma DOF 2026-11-13.
- **Fuente** · cpf.pdf.
- **SHA-256** · `5ac5887ce9eb08e502214e4f61aba614b40bf184607449e859d58c896b229025`.
- **Árbol de la auditoría inicial** · `f4370f0`.

## Resumen

| Resultado | Requisitos |
| --- | --- |
| Habilita | 3 |
| No verificable | 3 |
| No aplica | 9 |

Total de requisitos: 15.

## Hallazgos

Sin hallazgos abiertos.

## Matriz

| Requisito | Título | Aplicación | Resultado | Evidencia o motivo |
| --- | --- | --- | --- | --- |
| CPF:art.211-bis-1.p.1 | Modificación, destrucción o pérdida sin autorización en sistemas protegidos | Indirecto (tienda) | Habilita | `packages/postgres/test/integration/migrations.test.ts:128` «keeps the order timeline insert-only for the application role»; `packages/mcp/test/local-terminal.test.ts:130` «requires Git to exclude the secret path and rejects a tracked file»; `packages/postgres/README.md:102`; `docs/compliance/medidas-de-seguridad.md:1`; `packages/postgres/src/roles.ts:14`; `packages/pagaqr/test/unit/logger.test.ts:75` «never writes a trap value»; `packages/pagaqr/src/app/create-pagaqr.ts:69` |
| CPF:art.211-bis-1.p.2 | Conocimiento o copia de información sin autorización | Indirecto (tienda) | Habilita | `apps/demo/test/postgres/payment-routes.test.ts:282` «hides the timeline from another buyer just like an unknown order»; `packages/mcp/test/diagnostics.test.ts:166` «rejects an installed manifest linked to a private file»; `packages/mcp/README.md:20`; `docs/compliance/medidas-de-seguridad.md:1`; `packages/postgres/src/roles.ts:14`; `packages/pagaqr/test/unit/logger.test.ts:75` «never writes a trap value»; `packages/pagaqr/src/app/create-pagaqr.ts:69` |
| CPF:art.211-bis-2.p.1 | Afectación no autorizada a sistemas del Estado | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CPF:art.211-bis-2.p.2 | Conocimiento o copia no autorizada de sistemas estatales | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CPF:art.211-bis-2.p.3 | Supuesto especial de información de seguridad pública | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CPF:art.211-bis-3.p.1 | Alteración indebida por un usuario autorizado de sistema estatal | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CPF:art.211-bis-3.p.2 | Copia indebida por un usuario autorizado de sistema estatal | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CPF:art.211-bis-3.p.3 | Supuesto agravado en sistemas de seguridad pública | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CPF:art.211-bis-4.p.1 | Afectación no autorizada a sistemas de instituciones financieras | Indirecto (tienda) | Habilita | `packages/pagaqr/src/adapters/config/index.ts:67`; `docs/architecture.md:164`; `docs/runbooks/contrato-pey-real.md:3`; `docs/compliance/responsabilidad-compartida.md:1`; `docs/compliance/responsabilidad-compartida.md:85`; `packages/pagaqr/test/integration/startup.test.ts:369` «refuses a gateway URL different from the validated configuration»; `packages/postgres/src/roles.ts:14` |
| CPF:art.211-bis-4.p.2 | Conocimiento o copia no autorizada en sistemas financieros | Indirecto (tienda) | No verificable | `apps/demo/e2e/payment.spec.ts:314` «shows no sentinel value on success or error»; `docs/architecture.md:164`; `docs/runbooks/contrato-pey-real.md:3`; `docs/residuos-de-auditoria.md:134`; `docs/compliance/responsabilidad-compartida.md:64` |
| CPF:art.211-bis-5.p.1 | Afectación indebida por un usuario autorizado de sistema financiero | Indirecto (banco) | No verificable | `docs/residuos-de-auditoria.md:135`; `docs/compliance/responsabilidad-compartida.md:64` |
| CPF:art.211-bis-5.p.2 | Copia indebida por un usuario autorizado de sistema financiero | Indirecto (banco) | No verificable | `docs/residuos-de-auditoria.md:136`; `docs/compliance/responsabilidad-compartida.md:64` |
| CPF:art.211-bis-5.p.3 | Supuesto agravado para funcionario o empleado de entidad financiera | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CPF:art.211-bis-6 | Definición penal de instituciones del sistema financiero | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
| CPF:art.211-bis-7 | Agravante por uso de información en provecho propio o ajeno | No aplica (tienda) | No aplica | Fuera del alcance evaluado. |
