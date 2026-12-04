# Pautas para escribir pruebas

> Cómo se escribe una prueba en PagaQR para que demuestre algo.
>
> **Última actualización:** 2026-12-01

---

## El ciclo

1. **Rojo:** se escribe la prueba del comportamiento y se ve fallar **por su
   aserción** (no por un import ni por la configuración).
2. **Verde:** la implementación mínima que la hace pasar. Se corren solo las
   pruebas de lo tocado.
3. **Refactor:** se limpia sin salir del verde.

Un ciclo cubre **un** comportamiento: una regla observable que se enuncia en una
frase sin "y".

## Escenarios

Por cada comportamiento: un caso por clase válida, los límites (justo dentro y
justo fuera), un caso por clase inválida y uno por cada afirmación del criterio.

## Profundidad: la mutación

Un control de seguridad no está probado hasta que su mutación lo demuestra:

1. **Contrapeso:** la batería acotada en verde.
2. **Mutar:** un cambio escrito como el defecto real (no el literal que la
   aserción compara).
3. **Atribución:** la prueba que vigila ese control se pone roja por su
   aserción.
4. **Restaurar** el archivo por bytes y comprobar su huella.

## Dobles

- Solo en los bordes: la pasarela (pey simulado), el reloj y el entorno.
- **Nunca** un doble del puerto de persistencia como evidencia de la
  confirmación única: esa garantía se acredita contra la base real.

## Datos

- IDs únicos por caso; nada compartido entre pruebas.
- Montos en `Centavos` enteros.
- Valores sintéticos identificables (llaves, CLABE, celular) para buscarlos en
  logs y respuestas.

## Lo que no se hace

- `.skip`, `.only` o `.todo` en una prueba entregada.
- Ajustar una expectativa para que coincida con lo que el código hace sin
  decidir si es un defecto.
- Correr la suite completa a mitad de trabajo, o dos corridas a la vez.

## Firmas de aviso sintéticas

Las pruebas de integración de Postgres usan `standardwebhooks` para firmar sus
avisos sintéticos. La firma autentica bytes de un mensaje y se genera con una
llave de prueba. La derivación para almacenar contraseñas corresponde a otro
propósito. El vector independiente del receptor sigue verificando la
interoperabilidad de la firma.
