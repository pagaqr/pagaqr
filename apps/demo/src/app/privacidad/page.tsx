import { notFound } from "next/navigation";
import { getPrivacyNotice } from "../../pagaqr/privacy-notice";

export default function PrivacyPage() {
  const notice = getPrivacyNotice();
  if (!notice) notFound();
  return (
    <main className="container">
      <h1>{notice.heading}</h1>
      <p>{notice.identity}</p>
      <p>
        Usamos el celular que escribes para solicitar a pey el envío del cobro por CoDi. Puedes elegir QR sin
        ingresar el número. Para usar tu celular, el checkout te pide autorización por separado.
      </p>
      <p>{notice.details}</p>
      <section>
        <h2>Resumen opcional de pago</h2>
        <p>
          Si lo pides desde tu pedido, usamos la fecha y el importe que confirmó pey para generar un archivo
          para tu uso personal. Pedimos tu autorización para esta finalidad en el pedido. Puedes usar CoDi y
          consultar tu pedido aunque decidas omitir el resumen.
        </p>
      </section>
      <p>
        Para conocer el tratamiento de tus datos o ejercer tus derechos, escribe a{" "}
        <a href={`mailto:${notice.contact}`}>{notice.contact}</a>.
      </p>
      {notice.change ? (
        <section>
          <h2>Cambio del aviso</h2>
          <p>{notice.change[0]}</p>
          <p>{notice.change[1]}</p>
        </section>
      ) : null}
      <p>Versión del aviso: {notice.version}.</p>
    </main>
  );
}
