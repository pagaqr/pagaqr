# [Modulo] - Configuracion

> Variables de entorno y opciones de configuracion del modulo.
>
> **Template version:** 1.1

---

## 📋 Tabla de Contenidos

1. [Variables Requeridas](#-variables-requeridas)
2. [Variables Opcionales](#-variables-opcionales)
3. [Configuracion por Entorno](#-configuracion-por-entorno)
4. [Validacion](#-validacion)

---

## 🔴 Variables Requeridas

Estas variables **deben** estar definidas para que el modulo funcione.

| Variable         | Tipo   | Descripcion | Ejemplo         |
| ---------------- | ------ | ----------- | --------------- |
| `VAR_REQUIRED_1` | string | Descripcion | `valor_ejemplo` |
| `VAR_REQUIRED_2` | number | Descripcion | `3600`          |

### VAR_REQUIRED_1

**Proposito:** Explicacion detallada de para que sirve.

**Formato:** Descripcion del formato esperado.

**Donde obtenerlo:** Instrucciones para obtener el valor.

---

## 🟡 Variables Opcionales

Estas variables tienen valores por defecto y pueden omitirse.

| Variable         | Tipo    | Default   | Descripcion |
| ---------------- | ------- | --------- | ----------- |
| `VAR_OPTIONAL_1` | string  | `default` | Descripcion |
| `VAR_OPTIONAL_2` | number  | `60`      | Descripcion |
| `VAR_OPTIONAL_3` | boolean | `false`   | Descripcion |

### Categoria: [Nombre de Categoria]

| Variable         | Tipo   | Default | Descripcion |
| ---------------- | ------ | ------- | ----------- |
| `CATEGORY_VAR_1` | string | `value` | Descripcion |
| `CATEGORY_VAR_2` | number | `100`   | Descripcion |

### Categoria: [Otra Categoria]

| Variable      | Tipo    | Default | Descripcion |
| ------------- | ------- | ------- | ----------- |
| `OTHER_VAR_1` | boolean | `true`  | Descripcion |

---

## 🌍 Configuracion por Entorno

### Desarrollo

```bash
# .env.development
VAR_REQUIRED_1=dev_value
VAR_OPTIONAL_1=dev_setting
```

### Produccion

```bash
# .env.production
VAR_REQUIRED_1=prod_value
VAR_OPTIONAL_1=prod_setting
VAR_OPTIONAL_2=300  # Mayor tiempo en produccion
```

### Testing

```bash
# .env.test
VAR_REQUIRED_1=test_value
VAR_OPTIONAL_3=true  # Habilitar en tests
```

---

## ✅ Validacion

El modulo valida las variables de entorno al iniciar.

**Archivo de configuracion:** `src/[module]/config/`

### Errores Comunes

| Error                    | Causa                | Solucion          |
| ------------------------ | -------------------- | ----------------- |
| `VAR_X is required`      | Variable no definida | Agregar al `.env` |
| `VAR_X must be a number` | Formato incorrecto   | Verificar tipo    |
| `VAR_X must be positive` | Valor fuera de rango | Usar valor valido |

---

## 📄 Ejemplo Completo

```bash
# Configuracion minima del modulo
VAR_REQUIRED_1=mi_valor
VAR_REQUIRED_2=3600

# Configuracion opcional (valores mostrados son defaults)
VAR_OPTIONAL_1=default
VAR_OPTIONAL_2=60
VAR_OPTIONAL_3=false
```

---

## 🔗 Referencias

- [.env.example](../../../../.env.example) - Template de variables
- [env-reference.md](../../../env-reference.md) - Referencia global
- [API Endpoints](./api-endpoints.md) - Endpoints del modulo
