# 📚 Documentacion de Modulos

> Documentacion tecnica detallada para modulos complejos del sistema.

---

## 📋 Tabla de Contenidos

1. [Proposito](#-proposito)
2. [Indice de Modulos](#-indice-de-modulos)
3. [Cuando Documentar un Modulo](#-cuando-documentar-un-modulo)
4. [Estructura Estandar](#%EF%B8%8F-estructura-estandar)
5. [Como Crear Documentacion](#-como-crear-documentacion-para-un-nuevo-modulo)
6. [Marco Teorico y Fuentes](#-marco-teorico-y-fuentes)
7. [Referencias](#-referencias)

---

## 📖 Proposito

Esta carpeta contiene documentacion exhaustiva para modulos
que cumplen con los criterios de complejidad establecidos.
Cada modulo documentado sigue la estructura estandar
definida en [\_template/](./_template/README.md).

Para ver como se ve un README de modulo completado, consultar
[\_example/](./_example/README.md) como referencia de tono
y nivel de detalle.

---

## 📑 Indice de Modulos

| Modulo | Descripcion | Estado |
| ------ | ----------- | ------ |

---

## 🎯 Cuando Documentar un Modulo

Un modulo debe tener su propia carpeta de documentacion cuando cumple
**2 o mas** de los siguientes criterios:

| Criterio                   | Umbral  | Justificacion                       |
| -------------------------- | ------- | ----------------------------------- |
| Lineas de codigo           | > 2,000 | Complejidad significativa           |
| Numero de tests            | > 100   | Cobertura amplia indica complejidad |
| Endpoints publicos         | > 5     | API extensa requiere referencia     |
| Variables de configuracion | > 10    | Necesita documentar opciones        |
| Complejidad de dominio     | Alta    | Seguridad, pagos, integraciones     |

### En un Proyecto Frontend

Un frontend no ofrece endpoints: los consume. El criterio
"Endpoints publicos" se lee como **rutas navegables** del modulo
(cada patron de pagina una vez; el prefijo de idioma y los IDs no
multiplican). Los endpoints del backend que el modulo consume van a
su referencia, en `reference/routes-and-api.md`, enlazando el
contrato del backend en vez de copiarlo.

### Ejemplos de Modulos Candidatos

- **Autenticacion/Sesiones**: Seguridad, OAuth, JWT, gestion de sesiones
- **Pagos**: Integracion con pasarelas, estados de transaccion
- **Inventario**: Logica de stock, reservas, movimientos

### Ejemplos que NO Requieren Carpeta

- CRUD simples sin logica de negocio especial
- Modulos utilitarios (health, logging basico)
- Modulos con < 500 lineas y sin API publica

---

## 🏗️ Estructura Estandar

Cada modulo documentado sigue esta estructura:

```text
docs/modules/[nombre-modulo]/
├── README.md              # OBLIGATORIO: Overview + indice
├── architecture/          # OPCIONAL: Diagramas y alto nivel
│   ├── overview.md
│   ├── components.md
│   └── flows/
│       └── [flow-name].md
├── concepts/              # OPCIONAL: Explicaciones del "por que"
│   └── [concept-name].md
├── guides/                # OPCIONAL: How-to guides
│   └── [task-name].md
└── reference/             # RECOMENDADO: Datos factuales
    ├── api-endpoints.md   # Backend: endpoints que ofrece el modulo
    ├── routes-and-api.md  # Frontend: rutas, API consumida y cache
    ├── configuration.md
    └── [other].md
```

Ver templates detallados en
[\_template/](./_template/README.md) y ejemplo completado
en [\_example/](./_example/README.md).

---

## 🚀 Como Crear Documentacion para un Nuevo Modulo

1. Verificar que el modulo cumple los criterios de
   complejidad
2. Copiar la carpeta `_template/` con el nombre del modulo
3. Eliminar carpetas opcionales que no apliquen
4. Completar `README.md` del modulo (obligatorio).
   Consultar [\_example/README.md](./_example/README.md)
   como referencia de tono y nivel de detalle
5. Agregar el modulo a la tabla de este archivo
6. Crear PR para revision

```bash
# Ejemplo
cp -r docs/modules/_template docs/modules/payments
```

---

## 📚 Marco Teorico y Fuentes

Esta estructura de documentacion es una **implementacion
hibrida** basada en tres frameworks de la industria:
**Diataxis** (tipos de contenido), **The Good Docs Project**
(templates concretos) y **arc42** (arquitectura tecnica).

Para la fundamentacion completa de toda la arquitectura de
`docs/`, ver
[Fundamentacion de la Documentacion](../fundamentacion-documentacion.md).

### Mapeo del Template

```text
docs/modules/[nombre-modulo]/
├── README.md              ← Diataxis (overview) + TGDP (README)
├── architecture/          ← arc42 (secciones 3-6)
│   ├── overview.md        ← arc42 (context, constraints, strategy)
│   ├── components.md      ← arc42 (building blocks)
│   └── flows/             ← arc42 (runtime view)
├── concepts/              ← Diataxis (explanation) + TGDP (concept)
├── guides/                ← Diataxis (how-to) + TGDP (how-to)
└── reference/             ← Diataxis (reference) + TGDP (API ref)
```

---

## 🔗 Referencias

- [Fundamentacion de la Documentacion](../fundamentacion-documentacion.md) - Marco teorico completo
- [Guia de Estilo](../writing-style-guide.md) - Formato y redaccion
- [Estructura de Documentacion](../documentation-structure.md) - Organizacion y convenciones
- [Decisiones Arquitectonicas](../decisions/README.md) - ADRs del proyecto
- [Troubleshooting](../troubleshooting/README.md) - Base de conocimiento
