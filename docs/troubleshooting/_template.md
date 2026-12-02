# TSB-XXXX: Titulo Descriptivo del Problema

> **Severidad**: Alta | Media | Baja
> **Modulos afectados**: `modulo1`, `modulo2`
> **Fecha de resolucion**: YYYY-MM-DD
> **Estado**: Resuelto | En progreso | Investigando | Archived
> **Template version:** 1.1

> **Antes de crear:** verificar los criterios en
> [README.md](./README.md#cuando-crear-un-tsb). Si el bug
> ya fue fijo y no puede recurrir, basta con commit y
> changelog.

---

## Sintomas

<!-- Que se observaba? Incluir mensajes de error EXACTOS
     para facilitar busqueda con grep/ctrl+F -->

- Descripcion del comportamiento observado
- Mensaje de error exacto:

  ```text
  Error: Copiar el mensaje de error completo aqui
  ```

---

## Diagnostico

<!-- Como se identifico el problema? Documentar los pasos
     de investigacion para que otros no partan de cero -->

1. Primer paso de diagnostico
2. Segundo paso
3. Como se llego a la causa raiz

---

## Causa Raiz

<!-- 2-3 oraciones. Explicacion tecnica del por que
     ocurria, no solo que ocurria -->

Descripcion de la causa raiz del problema.

```text
Diagrama o flujo si aplica:
A -> B -> C -> A (loop)
```

---

## Solucion

<!-- Pasos especificos con codigo. Que SE HIZO para resolverlo -->

### Paso 1: Descripcion

```typescript
// archivo: src/ejemplo/archivo.ts
// ANTES
codigo_antes;

// DESPUES
codigo_despues;
```

### Paso 2: Descripcion

```typescript
// archivo: src/otro/archivo.ts
codigo_aplicado;
```

---

## Archivos Modificados

| Archivo                  | Cambio                 |
| ------------------------ | ---------------------- |
| `src/ejemplo/archivo.ts` | Descripcion del cambio |
| `src/otro/archivo.ts`    | Descripcion del cambio |

---

## Soluciones Descartadas

<!-- Que NO funciono y por que. Esta seccion evita que
     otros repitan los mismos intentos fallidos -->

| Intento    | Resultado   | Razon                        |
| ---------- | ----------- | ---------------------------- |
| Solucion A | No funciono | Explicacion de por que fallo |
| Solucion B | Parcial     | Explicacion de limitaciones  |

---

## Verificacion

<!-- Como verificar que el fix funciona -->

```bash
# Comandos para verificar
comando_de_verificacion
```

**Resultado esperado:**

- Descripcion del comportamiento correcto

---

## Lecciones Aprendidas

1. **Leccion 1**: Descripcion
2. **Leccion 2**: Descripcion

---

## Referencias

- [Link a issue de GitHub](https://github.com/...)
- [Documentacion oficial](https://docs.example.com/...)
- [Documento relacionado](./TSB-XXXX-relacionado.md)

---

## Tags

`tag1`, `tag2`, `tag3`
