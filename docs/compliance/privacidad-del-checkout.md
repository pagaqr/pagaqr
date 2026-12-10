# Privacidad del checkout

- [Plantilla de aviso integral](#plantilla-de-aviso-integral)
- [Presentación y constancia](#presentación-y-constancia)
- [ARCO, revocación y oposición](#arco-revocación-y-oposición)
- [Vulneraciones](#vulneraciones)
- [Revisión humana de una oposición](#revisión-humana-de-una-oposición)
- [Constancia de transferencias](#constancia-de-transferencias)

## Plantilla de aviso integral

Sustituye los campos entre corchetes y publica el resultado en una URL
estable. Completa la plantilla con cada dato que efectivamente trates.
[LFPDPPP, arts. 14–15, frs. I–VI, y Reglamento, arts. 23–27](responsabilidad-compartida.md#textos-de-referencia).

> **Responsable.** [Razón social], con domicilio en [domicilio completo],
> trata tus datos en este checkout. Contáctanos en [canal de privacidad].
>
> **Datos y finalidades necesarias.** Usamos [datos de pedido y contacto]
> para [gestionar compra y entrega], [datos y referencias de pago] para
> [verificar, conciliar y atender reclamaciones] y tu celular si eliges
> recibir el cobro por CoDi. [Indica los datos patrimoniales, financieros y
> sensibles, si existen, y la base de cada finalidad.]
>
> **Finalidades opcionales.** [Identifica cada uso secundario, cómo
> rechazarlo desde el principio y cómo dar consentimiento cuando procede.]
>
> **Destinatarios.** [Indica qué datos comunicas a pey, banco, alojamiento u
> otros, finalidad, carácter de cada destinatario, transferencias y medio
> para aceptar o rechazar las que requieran consentimiento.]
>
> **Protección de la operación.** [Describe en general el canal cifrado,
> acceso al pedido y comprobación del pago. Indica cómo atendemos solicitudes
> autorizadas de datos.]
>
> **Limitación y derechos.** [Canal, datos mínimos, acreditación y pasos
> para limitar uso o divulgación, ejercer acceso, rectificación, cancelación
> u oposición y revocar consentimiento.] Consulta [URL del procedimiento].
>
> **Cambios.** Publicamos cambios en [URL o canal efectivo]. Esta versión
> es [versión], en vigor desde [fecha].

## Presentación y constancia

Configura `PagaqrCheckout` con `phonePrivacyNotice` para presentar el
resumen, enlace local al integral y versión antes del campo de celular
(`packages/checkout-react/src/checkout.tsx:24`).
Incluye en el resumen identidad, domicilio, datos, finalidades y medios
para limitar usos. Mantén disponible el QR sin capturar el celular.
Registra por pedido o sesión la versión y fecha y hora de puesta a
disposición, sin copiar el número. Conserva una copia de cada versión
publicada. Registra por separado medio, fecha y manifestación cuando se
requiera consentimiento expreso. El acto de pedir un cobro requiere su
propia evaluación como evidencia de consentimiento.

Documenta si cada finalidad se funda en consentimiento o en una excepción,
como el tratamiento indispensable para la relación jurídica. Cuando se
requiera consentimiento expreso para datos patrimoniales o financieros,
obtén y guarda esa manifestación. Usa el consentimiento tácito solo cuando
proceda tras poner el aviso a disposición. Separa finalidades secundarias y,
antes de cambiar un uso de datos recibidos de pey, comunica el cambio y
obtén el consentimiento que proceda. Informa al comprador de la protección
general antes del pago. [LFPDPPP, arts. 5, 7, párrs. 1–5, 9, fr. IV, 11,
16, fr. II, y 58, frs. V, XIII y XV. Reglamento, arts. 29, fr. II, 30–31.
LFPC, arts. 1, fr. VIII, y 76 Bis, frs. I–II](responsabilidad-compartida.md#textos-de-referencia).

## ARCO, revocación y oposición

1. Abre un caso por cada solicitud. Registra fecha, derecho, alcance, canal,
   plazo, responsable y método proporcionado para acreditar identidad o
   representación. Atiende cada derecho de forma independiente.
2. Ubica los datos con el pedido de la tienda. Busca `order_id` en intentos,
   confirmaciones, entregas, cronología y QR. Usa `attempt_id` y
   `transaction_id` para incidencias, `incident_id` para resoluciones y el
   id autenticado del aviso para consultar su constancia. Busca las huellas
   solo cuando dispongas de un vínculo acreditado con la persona y acceso
   autorizado. En la demo, busca `store_privacy_notices` por `order_id`
   para ubicar la primera fecha de disponibilidad de cada `notice_version`.
   El registro acredita puesta a disposición y la manifestación se registra
   aparte (`apps/demo/src/store/postgres-orders.ts:114`). Revisa archivos,
   logs, copias y encargados pertinentes.
   [Inventario y campos](inventario-de-datos.md).
3. **Acceso.** Entrega por canal seguro los datos de la persona y condiciones
   de tratamiento, filtrando datos ajenos. **Rectificación.** Corrige el
   dato operativo y agrega una constancia vinculada al original cuando el
   registro sea evidencia. Informa a terceros que sigan tratando los datos.
4. **Cancelación.** Determina las excepciones y plazo legal. Retira el
   conjunto del uso ordinario, restringe consultas a quien atiende
   responsabilidades y registra motivo, inicio y fin del bloqueo. Incluye
   copias y encargados. Suprime al terminar el plazo y vuelve a aplicar las
   restricciones si restauras un respaldo. Comunica la cancelación.
5. **Revocación y oposición.** Cesa el uso correspondiente cuando proceda,
   incluida la oposición a decisiones automatizadas con efectos
   significativos. Registra desde cuándo aplica la revocación, sin efecto
   retroactivo, y motiva cualquier conservación o negativa.
6. Comunica determinación en hasta 20 días hábiles desde recepción y, si
   procede, ejecútala en hasta 15 días hábiles desde la respuesta. Registra
   una sola ampliación justificada por un periodo igual, cuando proceda.
   Guarda respuesta, evidencia de la acción y comunicación.

[LFPDPPP, arts. 2, frs. III y VIII, 7, párr. 6, 10, párr. 1, 21–25, 26,
frs. I–II, 28–33 y 58, frs. I–III, VI y XVI–XVII](responsabilidad-compartida.md#textos-de-referencia).

## Vulneraciones

El responsable confirma pérdida o destrucción, robo, extravío o copia, uso
o acceso indebido, o daño, alteración o modificación no autorizada. Delimita
titulares, periodo, base, respaldos y proveedores con el
[inventario](inventario-de-datos.md). Evalúa el efecto en derechos
patrimoniales y morales. Si es significativo, avisa de inmediato al confirmar
la vulneración e iniciar la revisión. Registra envío y seguimiento por
titular. Preserva el expediente, investiga causa, corrige y actualiza medidas.

> El [fecha] confirmamos [naturaleza de la vulneración]. Los datos involucrados
> son [categorías]. Puedes protegerte con [medidas para la persona]. Aplicamos
> [acciones inmediatas y de corrección]. Consulta el seguimiento en [canal
> y contacto responsable].

[LFPDPPP, art. 19 y Reglamento, arts. 63, frs. I–IV, 64–66, incluido
art. 65, frs. I–V, y 69](responsabilidad-compartida.md#textos-de-referencia).

## Revisión humana de una oposición

Si una limitación automatizada del pago puede tener un efecto significativo
sobre el titular, registra la regla y versión, explica la decisión aplicable
y ofrece revisión por una persona con facultad de resolver. Permite aportar
información y recibir la determinación por el canal de privacidad. Conserva
motivo, resultado y destinatarios autorizados.
[LFPDPPP, art. 26, fr. II](responsabilidad-compartida.md#textos-de-referencia).

## Constancia de transferencias

Registra por transferencia destinatario, papel, finalidad, datos mínimos,
base, aviso o manifestación aplicable, cláusula contractual o instrucción,
responsable, fecha y evidencia de entrega. Conserva este registro con el
expediente del tratamiento y coteja que el destinatario puede recibir
esos datos. Para una vulneración, usa el registro para identificar qué
sistemas y terceros deben confirmar el alcance.
[Reglamento de la LFPDPPP, art. 69](responsabilidad-compartida.md#textos-de-referencia).

## Necesidad para la relación con el titular

Antes de usar la excepción, registra la relación con el titular, el paso
del pedido o servicio que exige el tratamiento, el dato indispensable y
por qué una alternativa con menos datos no alcanza. Registra también la
fecha, el responsable que validó la base y el plazo de conservación.
Si la finalidad puede realizarse sin ese dato, vuelve a evaluar su base
y solicita consentimiento cuando corresponda. Revisa la decisión cuando
cambie el dato, la finalidad o el alcance de la relación.

En el checkout de referencia el QR está disponible sin ingresar el
celular. Si el comprador solicita un cobro al celular, deja constancia
por separado de la elección del canal y de la base que aplique. La
prueba de presentación acredita la versión del aviso y la ausencia del
campo de celular antes de elegir canal
(`apps/demo/test/integration/order-page.test.ts:82`).
[LFPDPPP, arts. 5, 7 y 9, fr. IV](responsabilidad-compartida.md#textos-de-referencia).

## Resumen opcional de un pago

En la tienda de referencia, la página del pedido presenta un aviso separado
para generar un resumen personal con la fecha y el importe confirmados por
pey. La opción se ofrece sin marcar. Cada descarga exige una acción
afirmativa, la sesión propietaria y la versión vigente del aviso disponible
para ese pedido. El servidor guarda la constancia de esta finalidad y
devuelve el resumen sin caché. El consentimiento telefónico no la autoriza.

Actualiza la versión del aviso de resumen cuando cambie esa finalidad, sus
datos o sus destinatarios. Presenta el aviso actualizado antes del nuevo
uso. Conserva el flujo CoDi disponible si la persona omite la descarga.
Mantén la operación dentro del aviso publicado por tu tienda.
[LFPDPPP, arts. 7, párr. 5, 11 y 58, fr. IX, reforma DOF 14-11-2025](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf).
[Reglamento de la LFPDPPP, art. 29, fr. II](responsabilidad-compartida.md#textos-de-referencia).

## Incumplimiento contractual

Si tu tienda guarda datos de un incumplimiento contractual, usa
`record-contract-default` con la fecha calendario del hecho y la referencia
del caso. El registro separado vence al cumplir 72 meses desde esa fecha.
Ejecuta diariamente `purge-contract-defaults` con el rol administrativo
y conserva evidencia del lote. La purga de esta tabla deja el pedido y el
asiento de pago con sus propios plazos.
[LFPDPPP, art. 10, párr. 3](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf#page=5).

## Bloqueo y comunicación de la cancelación

Registra la solicitud por el canal de privacidad. Si procede, documenta el
fundamento de la prescripción, su fecha de inicio y su plazo en días o meses.
`apply-cancellation` calcula el fin del bloqueo con el calendario de Ciudad
de México, registra el fundamento y retira el vínculo activo de la sesión.
El rol administrativo ejecuta `purge` al vencer. Después de comunicar la
cancelación, `record-cancellation-notice` vincula la constancia al expediente.

En una restauración aislada, reaplica las decisiones que obren en el
expediente anterior a la restauración. Si falta la solicitud, regístrala
antes de ejecutar `reapply-cancellation` con la fecha original de la decisión.
Purga los bloqueos vencidos y prueba el acceso con la sesión anterior antes
de abrir la copia. Conserva el expediente de comunicación fuera del respaldo
que se vaya a sustituir.
[LFPDPPP, arts. 24, párr. 3, y 25](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf#page=7).

### Búsqueda por conjunto en una cancelación

Antes de resolver, corre `review-cancellation` con el rol administrativo,
el caso y la huella de la sesión ya verificada. Usa la llave de huellas de la
tienda desde el entorno autorizado para buscar el vínculo de sesión. El
cotejo contrasta el esquema de la demo y deja constancia por tabla de los
vínculos encontrados, sin copiar sus valores. Una tabla nueva exige revisar
el inventario antes de registrar el resultado.

Determina la disposición de cada conjunto que resulte vinculado. Revisa
por separado los expedientes externos, respaldos y tablas sin llave de pedido
que tu operación pueda relacionar con la persona.
[LFPDPPP, art. 24, párr. 1](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf#page=7).
