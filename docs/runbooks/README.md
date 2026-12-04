# Runbooks

> Procedimientos operativos: que hacer, paso a paso, ante una alerta, un
> incidente o una operacion recurrente.
>
> **Última actualización:** 2026-12-02

---

## Cuando Crear un Runbook

Un runbook responde a "¿como ejecuto este procedimiento?". Crearlo cuando una
operacion:

- la puede tener que ejecutar alguien distinto de quien la conoce;
- se ejecuta bajo presion (una alerta, un incidente) o con poca frecuencia;
- tiene pasos cuyo orden importa o que no se pueden deshacer.

| Si la pregunta es... | Va en |
| --- | --- |
| "¿Como ejecuto este procedimiento?" | Un runbook (aqui) |
| "¿Como diagnostico este error conocido?" | Un TSB en [troubleshooting/](../troubleshooting/README.md) |
| "¿Por que el sistema funciona asi?" | Un concept en [modules/](../modules/README.md) |

Inspiracion: los *playbooks* de Google SRE, ligados a las alertas que los
disparan.

---

## Indice

| Runbook | Cuando se usa | Estado |
| --- | --- | --- |
| [Respuesta a incidentes](respuesta-a-incidentes.md) | Clasificar, contener, escalar y cerrar incidentes | Procedimiento |
| [Recuperar pagos](recuperar-pagos.md) | Restaurar con integridad de confirmación y entrega | Procedimiento |
| [Custodia de secretos](politica-de-llaves.md) | Rotar, revocar y dar de baja credenciales | Política |
| [Campaña de captura](campana-captura-pey.md) | Despliegue, custodia, rotación y purga | Listo para operación |
| [Aviso simplificado](aviso-privacidad-captura-pey.md) | Consentimiento individual antes del cobro | Listo para envío |
| [CI por SHA](ci-por-sha.md) | Reproducción de gate verde y rojo en GitHub | Pendiente de autorización |
| [Contrato con pey real](contrato-pey-real.md) | Cotejo supervisado con ambiente protegido | Pendiente de cuenta y revisión |
| [Publicar paquetes](publicar-paquetes.md) | Empaquetar y solicitar stage en npm | Pendiente de cuenta y revisión |
| [Desplegar la demo](desplegar-la-demo.md) | Variables, webhook, trabajo programado y comprobaciones de la tienda con pagos | Listo para operación; sin ensayo |
| [Cobro real con la demo](cobro-real-demo.md) | Cobro de punta a punta y su evidencia: pagado una vez, su rastro y un aviso repetido | Falta confirmar con pey cómo se paga en la cuenta de prueba |

---

## Quien enlaza aqui

Las reglas de alerta suelen apuntar a estos archivos por su ruta, y a veces a
una seccion concreta. **No renombrarlos, moverlos ni cambiar los encabezados
que una alerta enlaza** sin actualizar esas referencias.

---

## Contribuir

1. Copia [\_template.md](./_template.md) con un nombre que describa la
   operacion (`payment-reconciliation.md`, `db-restore.md`).
2. Completa todas las secciones; los pasos, en el orden en que se ejecutan.
3. Si una alerta lo dispara, enlaza el runbook desde la alerta y la alerta desde
   el runbook.
4. Agrega el runbook al indice.
5. Ensayalo (drill) antes de darlo por publicado.
