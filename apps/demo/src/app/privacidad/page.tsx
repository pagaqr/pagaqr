import {
  PRIVACY_CONTACT,
  PRIVACY_CONTEXT,
  PRIVACY_CONTROLLER,
  PRIVACY_NOTICE_VERSION,
} from "../../pagaqr/privacy-notice";

export default function PrivacyPage() {
  return (
    <main className="container">
      <h1>Aviso de privacidad de la demo</h1>
      <p>
        {PRIVACY_CONTROLLER} {PRIVACY_CONTEXT}
      </p>
      <p>
        PagaQR usa el celular que escribes para solicitar a pey el envío del cobro por CoDi. Puedes elegir QR
        sin ingresar el número. Para usar tu celular, el checkout te pide autorización por separado.
      </p>
      <p>
        El número se envía a pey al solicitar el cobro. Se conserva una huella para limitar los envíos y el
        rastro del pedido omite el celular. Para conocer el tratamiento de tus datos o ejercer tus derechos,
        escribe a <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a>.
      </p>
      <h2>Cambio del aviso</h2>
      <p>La versión anterior informaba el uso del celular para el cobro.</p>
      <p>La versión vigente pide una autorización separada para ese uso.</p>
      <p>Versión del aviso de la demo: {PRIVACY_NOTICE_VERSION}.</p>
    </main>
  );
}
