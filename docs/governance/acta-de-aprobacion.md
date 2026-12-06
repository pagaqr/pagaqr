# Acta de aprobación de seguridad y cumplimiento de PagaQR

**Estado** · Decisiones 1, 2, 3, 4 y 6 aprobadas el 2026-12-06 por Jorge Hernández Montero; la 5 queda pendiente de la comprobación en sesión. Propuesta original para aprobación de Jorge Hernández Montero,
responsable del proyecto, con participación de Erasmo, integrante del
equipo. Cada decisión surte efecto al registrarse su aprobación en Git.
Marca la decisión como aprobada o pendiente. El SHA del commit con
`Signed-off-by` se asienta en el expediente de la sesión después de crearlo.
Usa la misma referencia para las decisiones aprobadas en ese commit.

## Decisiones

- [Responsabilidades, suplencia y acceso](#1-responsabilidades-suplencia-y-acceso)
- [Funciones de privacidad y transmisiones](#2-funciones-de-privacidad-y-transmisiones)
- [Políticas vigentes y excepciones](#3-políticas-vigentes-y-excepciones)
- [Objetivos e indicadores](#4-objetivos-e-indicadores)
- [Capacitación y comprobación por rol](#5-capacitación-y-comprobación-por-rol)
- [Programa de riesgos de proveedores](#6-programa-de-riesgos-de-proveedores)

## 1. Responsabilidades, suplencia y acceso

Jorge dirige el proyecto, aprueba riesgos residuales y excepciones, y es
custodio de GitHub y npm. Erasmo opera Vercel y Neon en el proyecto de la
demo, mantiene el inventario de accesos y suple el triaje y la contención
si Jorge está ausente. Jorge suple la operación de la demo mediante un
acceso nominal previamente autorizado. Cada función conserva su revisión
independiente cuando el control exige dos personas.

Se autoriza acceso nominal y por función. Exige MFA en GitHub, npm, Vercel
y Neon donde se ofrezca, cuentas separadas para administración y desarrollo,
y credenciales limitadas y con vencimiento para agentes. Revisa accesos al
cambiar un integrante, antes de publicar y al menos trimestralmente. Reserva
una hora semanal de operación de seguridad y un bloque de revisión por
release en el que participen ambos. Registra las comprobaciones de permisos
y MFA en el inventario de las consolas. Al firmar, Jorge confirma que los
dos integrantes con acceso a recursos sensibles y su alcance quedan
identificados en esta decisión.

**Filas que cierra** · [OSPS](../compliance/matriz/openssf-osps-baseline.md)
`OSPS-GV-01.01` con la lista nominal de custodios aprobada, y
[NIST CSF](../compliance/matriz/nist-csf.md) `GV.RR-01` y `GV.RR-03`.

**Firma** · Jorge, nombre Jorge Hernández Montero · Fecha 2026-12-06 · Decisión aprobada · Referencia al commit DCO: el commit con `Signed-off-by` que agrega esta firma

## 2. Funciones de privacidad y transmisiones

Jorge asume la función de seguridad de datos personales de la demo.
Aprueba finalidades, avisos, bases del tratamiento y decisiones de
notificación. Erasmo opera el inventario, documenta accesos, tramita
solicitudes y escala incidentes. Erasmo suple la recepción y contención;
Jorge confirma las decisiones que requieren al responsable del tratamiento.
Ambos reciben esta asignación con la firma y el acuse de la decisión.

Erasmo prepara el registro de cada flujo habilitado con finalidad, datos,
destinatario, papel del receptor, base, necesidad, versión del aviso y
vigencia. Jorge aprueba cada alta o cambio antes de habilitarlo. Conserva
separados el encargo y la transferencia y documenta el supuesto que
sustenta una excepción al consentimiento, cuando corresponda.
[Registro de obligaciones](../compliance/responsabilidad-compartida.md#registro-de-obligaciones-y-controles).

**Filas que cierra** · [Reglamento de la LFPDPPP](../compliance/matriz/reglamento-lfpdppp.md)
`RLFPDPPP-2011:art.59` y `RLFPDPPP-2011:art.61.fr.II`, con el acuse de Erasmo.

**Firma** · Jorge, nombre Jorge Hernández Montero · Fecha 2026-12-06 · Decisión aprobada · Referencia al commit DCO: el commit con `Signed-off-by` que agrega esta firma

**Acuse** · Erasmo, nombre __________ · Fecha __________

## 3. Políticas vigentes y excepciones

Se ratifican las siguientes versiones, identificadas por SHA de Git.

| Política | Versión |
| --- | --- |
| [Seguridad y divulgación](../../SECURITY.md) | `a08e0f1` |
| [Gestión de riesgos y proveedores](../security/gestion-de-riesgos.md) | `c886bea` |
| [Modelo de amenazas](../security/modelo-de-amenazas.md) | `11b64b7` |
| [Respuesta a incidentes](../runbooks/respuesta-a-incidentes.md) y [custodia de llaves](../runbooks/politica-de-llaves.md) | `11b64b7` |
| [Responsabilidad compartida](../compliance/responsabilidad-compartida.md), [privacidad del checkout](../compliance/privacidad-del-checkout.md) y [medidas de seguridad](../compliance/medidas-de-seguridad.md) | `492f728` |
| [Operación segura](../compliance/operacion-segura.md) | `c886bea` |
| [Publicación de paquetes](../runbooks/publicar-paquetes.md) | `9cca218` |

Jorge decide divulgación coordinada. Erasmo documenta el caso, sus
versiones, mitigación y evidencia. Si corresponde publicar, el aviso
incluye el CVE existente o el que asigne la autoridad de numeración.
Se revisan las políticas antes de un release y después de un incidente
o cambio de proveedor.

Se registra el bypass de administrador mediante PR en la regla `28673288`.
Jorge es dueño del riesgo de omitir revisión o gate. Aprueba su uso solo
para recuperación, con Erasmo como revisor de los cambios de Jorge, sin
aprobación propia, con CI y CodeQL verdes del SHA propuesto y con motivo
asentado en el PR. Revísalo en siete días naturales desde la firma y
tramita el retiro del bypass si no hay una excepción vigente aprobada.
Erasmo conserva el resultado de la revisión. Las demás excepciones llevan
control compensatorio, dueño, vencimiento y prueba de cierre.
[Revisión de controles](../security/revision-de-controles.md).

**Fila que cierra** · [NIST CSF](../compliance/matriz/nist-csf.md) `ID.RA-07`,
con la excepción actual registrada y su seguimiento asignado.

**Firma** · Jorge, nombre Jorge Hernández Montero · Fecha 2026-12-06 · Decisión aprobada · Referencia al commit DCO: el commit con `Signed-off-by` que agrega esta firma

## 4. Objetivos e indicadores

| Objetivo | Meta e indicador | Revisión |
| --- | --- | --- |
| Evitar confirmación indebida o doble entrega | Cero pedidos confirmados sin evidencia, cero confirmaciones duplicadas y cero entregas duplicadas en los casos de contrato e incidentes | En cada PR y cada semana operativa |
| Publicar un artefacto íntegro | Todos los paquetes liberados coinciden con el SHA aprobado, el gate y la huella del tarball | En cada release |
| Limitar exposición de secretos y datos | Cero hallazgos confirmados de secretos o datos del comprador en el diagnóstico del SDK | En cada PR y cada semana operativa |
| Recuperar sin duplicar efectos | Cada ensayo concilia confirmación, entrega y expediente antes de reabrir | Cada trimestre y al cambiar la base o el proveedor |

Jorge aprueba tolerancia cero a exposición de secretos, confirmación
indebida y doble entrega. Un riesgo residual alto requiere mitigación o
una excepción aprobada conforme a la decisión 3. Erasmo comunica los
indicadores y los resultados semanales. Jorge revisa y acuerda acciones.

**Filas que cierra** · [NIST CSF](../compliance/matriz/nist-csf.md)
`GV.RM-01` y `GV.RM-02`.

**Firma** · Jorge, nombre Jorge Hernández Montero · Fecha 2026-12-06 · Decisión aprobada · Referencia al commit DCO: el commit con `Signed-off-by` que agrega esta firma

**Acuse de objetivos e indicadores** · Erasmo, nombre __________ · Fecha __________

## 5. Capacitación y comprobación por rol

Ambos revisan el [modelo de amenazas](../security/modelo-de-amenazas.md),
la [práctica de manejo de datos](../compliance/medidas-de-seguridad.md#práctica-de-manejo-de-datos)
y las [pruebas de PagaQR](../../test/README.md). Cada seis meses y cuando
cambien responsabilidades, repiten la comprobación y actualizan los temas.

| Participante | Comprobación durante la sesión | Resultado observado |
| --- | --- | --- |
| Jorge, responsable y mantenedor | Explica cómo aplican al proyecto los [principios de diseño seguro de OpenSSF](https://www.bestpractices.dev/en/criteria/0#know_secure_design). Identifica contramedidas frente a inyección, acceso indebido, registro de secretos y confirmación duplicada en los documentos del corte. | __________ |
| Erasmo, operación y desarrollo | Explica cómo separa roles, revoca acceso, conserva evidencia del incidente, tramita una solicitud de datos y verifica restauración sin duplicar entregas. | __________ |

Registra la fecha y una frase con lo observado por persona. Firma la
decisión después de la comprobación. Usa escenarios sintéticos en la sesión.

**Filas que cierra con la comprobación asentada** ·
[CIS](../compliance/matriz/cis-controls-8.1.2.md) `16.9`,
[NIST SSDF](../compliance/matriz/nist-ssdf-1.1.md) `PO.2.2`,
[OpenSSF Best Practices](../compliance/matriz/openssf-best-practices.md)
`know_secure_design` y `know_common_errors`,
[NIST CSF](../compliance/matriz/nist-csf.md) `PR.AT-02` y
[Reglamento de la LFPDPPP](../compliance/matriz/reglamento-lfpdppp.md)
`RLFPDPPP-2011:art.61.fr.VIII`.

**Firma** · Jorge, nombre __________ · Fecha __________ · Decisión pendiente de la comprobación en sesión · Referencia al commit DCO __________

**Participante** · Erasmo, nombre __________ · Fecha __________

## 6. Programa de riesgos de proveedores

Se aprueba la [guía de evaluación](../compliance/proveedores-de-la-demo.md)
en versión `492f728`. Erasmo prepara la evaluación antes de contratar,
renovar con cambio de alcance o dar acceso a datos, pagos o publicación.
Identifica datos, permisos, encargados, continuidad, recuperación,
procedencia y salida. Registra alcance del plan, evidencia, faltantes y
riesgo residual. Jorge aprueba el alta y las condiciones de corrección.
Los servicios de cobro, base y publicación requieren evidencia del plan
efectivo y de su recuperación o sustitución. Revisa proveedores críticos
cada trimestre y después de un incidente o cambio de servicio.

**Fila que cierra** · [NIST CSF](../compliance/matriz/nist-csf.md) `GV.SC-01`.

**Firma** · Jorge, nombre Jorge Hernández Montero · Fecha 2026-12-06 · Decisión aprobada · Referencia al commit DCO: el commit con `Signed-off-by` que agrega esta firma

**Acuse del programa** · Erasmo, nombre __________ · Fecha __________
