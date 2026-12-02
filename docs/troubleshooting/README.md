# Base de Conocimiento - Troubleshooting

> Base de conocimiento para problemas encontrados y sus
> soluciones.

---

## Cuando Crear un TSB

Un TSB documenta **conocimiento diagnostico** — como
reconocer un problema y que hacer cuando ocurre. No es lo
mismo que un bug fix:

| | Bug fix | TSB |
| --- | --- | --- |
| **Objetivo** | Cambiar el sistema para que no pase | Ayudar a personas cuando pasa |
| **Audiencia** | El codigo (changelog, commit) | Devs futuros, on-call, soporte |
| **Pregunta** | "Como hacemos que deje de pasar?" | "Cuando pasa, como lo diagnostico y resuelvo?" |

### Crear TSB cuando (cualquiera de estas)

- El problema ha ocurrido **2+ veces** (o es probable que
  recurra)
- El diagnostico fue **no trivial** (causa raiz no obvia,
  alguien invirtio tiempo significativo)
- Alguien distinto al que lo resolvio podria necesitar
  resolverlo en el futuro
- Existe workaround pero **no hay fix permanente** aun
- El problema revelo un **patron sistemico**, no una
  instancia aislada
- Problemas de **entorno, configuracion o compatibilidad**
  que dependen de combinaciones especificas
- Usuarios fueron visiblemente impactados

### NO crear TSB cuando (todas estas juntas)

- El bug ya esta fijo y el fix **elimina toda posibilidad
  de recurrencia**
- El diagnostico fue trivial (causa obvia, fix obvio)
- Ningun usuario fue impactado
- Nadie mas necesitara resolver este problema
- Es un incidente puntual sin patron mas amplio

> **Regla practica:** si alguien mas podria enfrentar el
> mismo problema y perderia tiempo diagnosticandolo, vale
> la pena un TSB. Si el fix hace imposible que recurra,
> basta con el commit y el changelog.

---

## Guia Rapida por Sintoma

| Sintoma | Documento | Severidad |
| ------- | --------- | --------- |

---

## Indice por Modulo

> Agregar subsecciones por modulo conforme se creen TSBs.

---

## Indice por Tags

| Tag | Documentos |
| --- | ---------- |

---

## Contribuir

### Crear un Nuevo Documento

1. Copia [\_template.md](./_template.md) con el siguiente
   numero disponible
2. Nombra el archivo: `TSB-XXXX-descripcion-corta.md`
3. Completa **todas** las secciones de la plantilla
4. Actualiza este README con el nuevo documento
5. Agrega tags relevantes para busqueda

### Convenciones

- **TSB** = TroubleShooting Base
- Numeracion secuencial: `0001`, `0002`, etc.
- Nombres en kebab-case: `TSB-0003-nuevo-problema.md`
- Incluir mensajes de error **exactos** para facilitar
  busqueda
- Documentar soluciones descartadas para evitar repetir
  errores

### Severidad

| Nivel     | Descripcion                              |
| --------- | ---------------------------------------- |
| **Alta**  | Bloquea el desarrollo o produccion       |
| **Media** | Afecta funcionalidad pero hay workaround |
| **Baja**  | Molestia menor o edge case               |

### Estados

| Estado           | Descripcion                                        |
| ---------------- | -------------------------------------------------- |
| **Resuelto**     | Problema solucionado y verificado                  |
| **En progreso**  | Solucion en desarrollo o parcialmente implementada |
| **Investigando** | Causa raiz aun no identificada                     |
| **Archived**     | Problema obsoleto o solucion incorporada al codigo |

---

## Estadisticas

| Metrica              | Valor      |
| -------------------- | ---------- |
| Total de documentos  | 0          |
| Problemas resueltos  | 0          |
| Ultima actualizacion | YYYY-MM-DD |
