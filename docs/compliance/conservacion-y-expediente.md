# Expediente y conservación de mensajes

- [Recepción y evidencia](#recepción-y-evidencia)
- [Falsa atribución](#falsa-atribución)
- [Constancia NOM-151](#constancia-nom-151)
- [Alcance del acuse técnico](#alcance-del-acuse-técnico)
- [Verificación del procedimiento de sello](#verificación-del-procedimiento-de-sello)

## Recepción y evidencia

Designa en el acuerdo con pey el sistema receptor, destinatario, formato
del aviso, método de identificación, acuse, plazos y reintentos. La tienda
es destinataria del aviso en su webhook y pey es su emisor. Documenta
también las partes y sistemas de cada mensaje que conserves.
[Código de Comercio, arts. 89, 89 Bis, 90, fr. II, 90 Bis, párr. 1,
fr. I, y 91, fr. I](responsabilidad-compartida.md#textos-de-referencia).

| Hito | Qué acredita el expediente |
| --- | --- |
| Recibido | Hora de ingreso al receptor designado. El acuse técnico pactado y los registros de entrega se conservan por separado. |
| Autenticado | Verificación de los bytes originales, id de aviso y SHA-256. La verificación Standard Webhooks usa un secreto compartido (`packages/pagaqr/src/adapters/fetch/index.ts:22`). |
| Procesado | El SDK coteja la evidencia de la consulta autenticada y decide pendiente, confirmación o incidencia según el resultado (`packages/pagaqr/src/app/notice-handler.ts:57`, `packages/pagaqr/src/core/decision.ts:254`). |
| Asentado | La base conserva el resultado durable y su aptitud para acusar. El expediente distingue conciliación sin aviso, reentrega y recepción sin decisión asentada. |

El `2xx` es el acuse técnico acordado. Guarda por separado la evidencia de
entrega a pey. Documenta qué requisitos expresa, si hubo acuse por acto y
cómo se notificó al emisor. Si vence el
plazo pactado sin acuse, registra aviso, nuevo plazo aplicable y resultado.
[Código de Comercio, art. 92, fr. I, incs. a–b, fr. III, inc. b,
y fr. IV](responsabilidad-compartida.md#textos-de-referencia).

Usa `exportOrderEvidence(pool, orderId, authorize)` de `@pagaqr/postgres`
desde un canal administrativo. La autorización se comprueba antes de
consultar. Obtén la versión del formato, las constancias de aviso autenticado,
cronología, resultado durable, entrega y SHA-256 del contenido serializado.
Verifica la huella en cada destino. Registra identidad del exportador, fecha,
versión, origen y cadena de custodia. Coteja la huella del aviso contra el original exacto cuando
dispongas de él. La exportación preserva la evidencia generada por el SDK.
Los originales mercantiles y sus archivos los custodia la tienda, con copia
íntegra, legible, accesible y bajo su control. Si digitalizas papel, aplica
el apéndice B de la NOM y guarda evidencia del método.

Documenta qué originales contienen derechos u obligaciones y el plazo que
les corresponde. Distingue el mínimo mercantil de diez años y el plazo fiscal
general de cinco años conforme al [cuadro por finalidad](inventario-de-datos.md#plazos-por-finalidad).
Bloquea su uso ordinario cuando aplique, limita el acceso y acredita
restitución y consulta. Comprueba que el rol de runtime carezca de facultad
de alterar el rastro. [Código de Comercio, arts. 38, 46 Bis, 49, párr. 2,
93, párr. 1, 93 Bis, frs. I–II, y 95 Bis 2. LFPC, art. 76 Bis 1,
fr. IV](responsabilidad-compartida.md#textos-de-referencia).

## Falsa atribución

Ante aviso de pey que desconozca un mensaje o indicios razonables de falsa
atribución, pausa la actuación basada en él. Abre incidente, preserva el
original disponible, huella, acuses, timestamps y resultados. Pide
confirmación por el canal pactado y coteja con consultas de pey y el banco.
Registra quién avisó, a qué mensaje se refiere y la decisión posterior.
Conserva la historia y agrega la rectificación o resolución por separado.

La comprobación HMAC acredita autenticación técnica bajo el procedimiento
acordado. Una firma avanzada o exclusiva requiere evidencias del emisor y
del mecanismo de firma. La huella permite detectar alteración del original
cuando se coteja con los bytes conservados. [Código de Comercio, arts.
90 Bis, párr. 2, frs. I–II, 95, párr. 1, y 97,
frs. III–IV](responsabilidad-compartida.md#textos-de-referencia).

## Constancia NOM-151

1. Identifica el original que debe conservarse. Elige un Prestador de
   Servicios de Certificación (PSC) acreditado y confirma algoritmo publicado
   por la Secretaría y OID de política. Calcula la huella con ese algoritmo
   sobre los bytes exactos. Distingue un original de su exportación. Cada
   constancia respalda el archivo concreto al que corresponde.
2. Si el algoritmo publicado aplicable es SHA-256, genera una solicitud
   RFC 3161 con el OID pactado. Envía la solicitud que contiene la huella
   al PSC por el medio acordado. Custodia el original y la constancia.

   ```sh
   openssl ts -query -digest "$HUELLA_HEX" -sha256      -tspolicy "$OID_POLITICA" -cert -out solicitud.tsq
   ```

3. Obtén certificados confiables del PSC. Verifica firma, cadena, política,
   fecha, serie y correspondencia con la solicitud. Recalcula la huella
   desde el original y verifica contra el sello con el algoritmo publicado.
   Ambas comprobaciones deben terminar con `Verification: OK`. Una
   discrepancia se investiga antes de usar la constancia.

   ```sh
   openssl ts -verify -queryfile solicitud.tsq -in constancia.tsr      -CAfile confianza-psc.pem -untrusted intermedios-psc.pem
   openssl ts -verify -data original -in constancia.tsr      -CAfile confianza-psc.pem -untrusted intermedios-psc.pem
   ```

4. Inventaría original, algoritmo, OID, PSC, certificado, series, fecha,
   vigencia y verificación. Vigila cambios de normas y algoritmos.
   Si se requiere extensión o contingencia, envía una solicitud nueva y
   el sello vigente al PSC antes de perder vigencia. Conserva la cadena
   y verifica cada sello, fecha inicial y vínculo de series.

[NOM-151-SCFI-2016, nums. 2, 5.1 y 6.3, apéndice A, nums. A.2.1–A.2.4,
A.5.1, incs. a–d, A.8.2, inc. a, A.8.3, inc. d,
A.8.4.2 y A.8.5–A.8.6](responsabilidad-compartida.md#textos-de-referencia).

## Alcance del acuse técnico

Para conciliar un acuse, relaciona id del aviso, hora, huella y el estado de
asiento bajo `exportOrderEvidence`. La exportación distingue un aviso
autenticado que ingresó de otro ya asentado. Conserva el registro del
proveedor para el acuse que efectivamente recibió y el formato técnico
pactado. Coteja cada requisito técnico según qué expresa ese acuse.
[Código de Comercio, art. 92, fr. IV](responsabilidad-compartida.md#textos-de-referencia).

## Verificación del procedimiento de sello

En un ensayo con OpenSSL 3.5.7 y una autoridad de tiempo local se verificó
la solicitud y se comprobó el original exacto contra el sello. En ambos
casos la herramienta devolvió `Verification: OK`. El archivo modificado
dio `message imprint mismatch` y salida distinta de cero. En una emisión
del PSC verifica además el certificado confiable y la política y el
algoritmo que el PSC y la Secretaría indiquen.

| Registro del ensayo | Valor |
| --- | --- |
| Original | Archivo sintético separado del expediente público y del aviso real. |
| Huella y política | SHA-256 y OID privado de laboratorio. El OID aplicable se toma del PSC en la operación. |
| Comprobación | Firma, solicitud y huella del archivo coinciden para el original; el cambio de bytes se rechaza. |

Conserva original, solicitud, respuesta, certificado de confianza, fecha,
serie y salida de verificación. Esta prueba acredita el recorrido con
datos sintéticos. La constancia de conservación la emite el PSC habilitado.
[NOM-151-SCFI-2016, apéndice A](responsabilidad-compartida.md#textos-de-referencia).
