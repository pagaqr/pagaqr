# Runbook: [Nombre de la operacion]

- **Status:** Draft | Publicado
- **Owner:** [equipo o rol]
- **Ultima revision:** YYYY-MM-DD
- **Template version:** 1.0

<!-- Una frase: que resuelve este procedimiento y cuando se usa. -->

---

## Trigger

<!-- Que dispara este runbook: una alerta (con su nombre exacto), un tipo de
     incidente o una operacion programada. -->

- [Alerta `NombreDeLaAlerta`, o evento que lo dispara]

## Impacto

<!-- Que se rompe o se arriesga mientras no se actua. Ayuda a priorizar. -->

## Pre-requisitos

- [Accesos, credenciales o herramientas necesarias]

## Diagnostico

<!-- Como confirmar que el problema es este y no otro. Comandos con su
     salida esperada. -->

1. [Paso]

## Mitigacion

<!-- Pasos para detener el dano, en el orden en que se ejecutan. Marcar los
     que no se pueden deshacer. -->

1. [Paso]

## Verificacion

<!-- Como saber que funciono: la alerta se despeja, una metrica vuelve a su
     rango, un endpoint responde. -->

- [Senal]

## Rollback

<!-- Como volver atras si la mitigacion empeora las cosas. Si no hay vuelta
     atras, decirlo. -->

## Escalation

| Severidad | Cuando | A quien |
| --- | --- | --- |
| [Critica] | [condicion] | [rol o canal] |

## Post-incidente

<!-- Que registrar y donde: postmortem, TSB si el diagnostico fue no trivial,
     actualizacion de este runbook. -->

## Referencias

- [Alertas o documentos relacionados]
