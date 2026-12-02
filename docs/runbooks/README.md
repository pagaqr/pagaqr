# Runbooks

> Procedimientos operativos: que hacer, paso a paso, ante una alerta, un
> incidente o una operacion recurrente.
>
> **Ultima actualizacion:** YYYY-MM-DD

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
