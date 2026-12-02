# Notifications

> **Estado:** Publicado
> **Ultima actualizacion:** 2026-01-15
> **Responsable:** Equipo Backend
> **Template version:** 1.1

Sistema de notificaciones que gestiona el envio de alertas
a usuarios a traves de multiples canales (email, push, in-app).
Centraliza la logica de dispatch para que otros modulos no
necesiten conocer los detalles de cada canal.

> **Nota:** Este es un modulo ficticio de ejemplo. Su
> proposito es mostrar como se ve un README completado
> a partir de
> [\_template/README.md](../_template/README.md).
> **No copiar esta carpeta para crear modulos nuevos** —
> copiar `_template/` en su lugar y usar este archivo como
> referencia de tono y nivel de detalle.

---

## 📋 Tabla de Contenidos

1. [Vision General](#-vision-general)
2. [Arquitectura](#%EF%B8%8F-arquitectura)
3. [Inicio Rapido](#-inicio-rapido)
4. [Documentacion Detallada](#-documentacion-detallada)
5. [Referencias Relacionadas](#-referencias-relacionadas)

---

## 📖 Vision General

### Proposito

El modulo de notificaciones resuelve la necesidad de
comunicar eventos del sistema a los usuarios de forma
confiable y trazable. Antes de su existencia, cada modulo
implementaba su propia logica de envio de emails, generando
duplicacion y comportamiento inconsistente.

Actua como punto unico de dispatch: otros modulos publican
eventos (ej: "pedido confirmado", "contrasena restablecida")
y este modulo decide que canal usar, aplica templates y
registra el resultado del envio.

### Alcance

**Incluye:**

- Envio de emails transaccionales (bienvenida, recuperacion
  de contrasena, confirmaciones)
- Notificaciones in-app (bandeja de notificaciones)
- Registro y trazabilidad de envios (log de entregas)
- Gestion de templates por tipo de notificacion

**NO incluye:**

- Notificaciones push moviles (ver modulo `mobile-push`)
- Envio de SMS (fuera de alcance actual)
- Marketing y campanas masivas (responsabilidad de
  herramientas externas)

### Metricas del Modulo

| Metrica                    | Valor |
| -------------------------- | ----- |
| Lineas de codigo           | ~3200 |
| Tests unitarios            | 87    |
| Tests E2E                  | 24    |
| Endpoints publicos         | 6     |
| Variables de configuracion | 12    |

---

## 🏗️ Arquitectura

### Diagrama de Contexto

```mermaid
graph TB
    Orders[Modulo Orders] -->|evento| Module[Notifications]
    Auth[Modulo Auth] -->|evento| Module
    Module --> SMTP[Servidor SMTP]
    Module --> DB[(Base de Datos)]
    Module --> Queue[(Cola de Mensajes)]
    User[Usuario] -->|consulta bandeja| Module
```

### Componentes Principales

| Componente       | Responsabilidad            | Ubicacion                              |
| ---------------- | -------------------------- | -------------------------------------- |
| Controller       | Endpoints HTTP             | `src/notifications/notifications.controller` |
| Service          | Orquestacion de envios     | `src/notifications/notifications.service`    |
| TemplateEngine   | Renderizado de plantillas  | `src/notifications/services/template-engine` |
| DispatchStrategy | Seleccion de canal         | `src/notifications/services/dispatch`        |
| Repository       | Persistencia de historial  | `src/notifications/infrastructure/`          |

Ver detalles en
[architecture/overview.md](./architecture/overview.md).

---

## 🚀 Inicio Rapido

### Prerequisitos

- Servidor SMTP accesible (desarrollo: Mailpit en
  `localhost:1025`)
- Base de datos con migraciones aplicadas
- Variables de entorno configuradas (ver
  [reference/configuration.md](./reference/configuration.md))

### Configuracion Minima

```bash
# Obligatorias
SMTP_HOST=localhost
SMTP_PORT=1025
SMTP_FROM=noreply@example.com
NOTIFICATIONS_ENABLED=true
```

### Verificar Funcionamiento

```bash
curl http://localhost:3000/api/notifications/health
# Respuesta esperada: { "status": "ok" }
```

---

## 📚 Documentacion Detallada

### Arquitectura y Diagramas

| Documento                                                  | Descripcion                 |
| ---------------------------------------------------------- | --------------------------- |
| [architecture/overview.md](./architecture/overview.md)     | Contexto y objetivos        |
| [architecture/components.md](./architecture/components.md) | Building blocks por capa    |
| [architecture/flows/](./architecture/flows/)               | Flujo de envio, reintentos  |

### Conceptos y Explicaciones

| Documento                                                            | Descripcion                       |
| -------------------------------------------------------------------- | --------------------------------- |
| [concepts/dispatch-strategy.md](./concepts/dispatch-strategy.md)     | Como se elige el canal de envio   |
| [concepts/template-rendering.md](./concepts/template-rendering.md)   | Motor de plantillas y variables   |

### Guias Practicas

| Guia                                                                   | Caso de uso                        |
| ---------------------------------------------------------------------- | ---------------------------------- |
| [guides/agregar-tipo-notificacion.md](./guides/agregar-tipo-notificacion.md) | Registrar un nuevo tipo de alerta  |
| [guides/configurar-smtp.md](./guides/configurar-smtp.md)              | Conectar con servidor de correo    |

### Referencia Tecnica

| Documento                                                  | Contenido                         |
| ---------------------------------------------------------- | --------------------------------- |
| [reference/api-endpoints.md](./reference/api-endpoints.md) | Endpoints y errores de negocio    |
| [reference/configuration.md](./reference/configuration.md) | 12 variables de entorno           |

---

## 🔗 Referencias Relacionadas

### Documentacion Interna

- [Guia de Estilo](../../writing-style-guide.md)
- [Estructura de Documentacion](../../documentation-structure.md)
- [Decisiones Arquitectonicas](../../decisions/README.md)
- [Troubleshooting](../../troubleshooting/README.md)

### Documentacion Externa

- [Nodemailer](https://nodemailer.com/) - Libreria de
  envio de emails
- [Mailpit](https://mailpit.axllent.org/) - Servidor
  SMTP para desarrollo

### ADRs Relacionados

| ADR                                              | Titulo                          | Estado   |
| ------------------------------------------------ | ------------------------------- | -------- |
| [0003](../../decisions/0003-dispatch-strategy.md) | Estrategia de dispatch por cola | accepted |
| [0007](../../decisions/0007-template-engine.md)   | Motor de templates              | accepted |

---

## 📝 Historial de Cambios

| Fecha      | Version | Descripcion                        |
| ---------- | ------- | ---------------------------------- |
| 2026-01-15 | 1.1.0   | Agregar soporte notificaciones in-app |
| 2025-11-20 | 1.0.0   | Version inicial                    |
