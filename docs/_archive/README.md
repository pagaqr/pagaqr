# Archivo

> Documentos que ya no se mantienen, conservados durante un ciclo de release
> antes de eliminarlos, segun la
> [politica de deprecacion](../documentation-structure.md#deprecacion-de-documentos).

Nada de lo que hay aqui describe el sistema actual. Cada documento lleva un
banner con el motivo y adonde mirar en su lugar.

---

## Documentos

| Documento | Archivado | Motivo | Ver en su lugar |
| --- | --- | --- | --- |

**Eliminacion prevista:** [release o fecha].

---

## Como archivar

1. Pon el banner al inicio, bajo el titulo:

   ```markdown
   > **DEPRECATED (YYYY-MM-DD):** este documento ya no se mantiene y se
   > elimina en la siguiente release. Motivo: [...]. Ver [nuevo](../ruta.md).
   ```

2. Rescata antes lo que siga vivo (un pendiente, una convencion) y llevalo a
   su sitio.
3. Mueve el archivo con `git mv` y actualiza los enlaces que apuntaban a el.
4. Agregalo a la tabla de arriba.
