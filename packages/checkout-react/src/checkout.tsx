import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { type Channel, isLocalBasePath, qrUrl } from "./contract.js";
import type { Notice, State, View } from "./machine.js";
import { formatCentavos, isPositiveSafeInteger } from "./money.js";
import { normalizePhone } from "./phone.js";
import { type PaymentActions, usePayment } from "./use-payment.js";

export interface CheckoutPhonePrivacyNotice {
  readonly summary: string;
  readonly href: string;
  readonly version: string;
  /** Require an explicit confirmation before sending the phone. */
  readonly requireConsent?: boolean;
}

export interface PagaqrCheckoutProps {
  /** The store order to pay. */
  readonly orderId: string;
  /** The order version the buyer saw; the server refuses the charge if it changed. */
  readonly orderVersion: number;
  /** Who the buyer pays, as the store reads it on the server. */
  readonly merchantName: string;
  /** Optional plain-text context about the payee, supplied by the store. */
  readonly merchantNotice?: string;
  /** The order total in whole centavos, from the same read as `orderVersion`. */
  readonly totalCentavos: number;
  /** The store's short notice and its local privacy page, shown before entering a phone. */
  readonly phonePrivacyNotice?: CheckoutPhonePrivacyNotice;
  /** Where the store mounts the payment routes; a local path. Defaults to `/api/pagaqr`. */
  readonly basePath?: string;
  /** Wait between status reads while the payment is open. Defaults to 3000 ms. */
  readonly pollIntervalMs?: number;
  /** Called once per order and mount when the server confirms the payment. */
  readonly onPaid?: () => void;
  /** The `fetch` used for every request; tests and previews pass a double. */
  readonly fetch?: typeof globalThis.fetch;
}

const NOTICES: Readonly<Record<Notice, string>> = {
  invalid_request: "No pudimos crear el cobro. Inténtalo de nuevo.",
  forbidden: "No pudimos crear el cobro desde esta página. Recárgala e inténtalo de nuevo.",
  method_not_allowed: "No pudimos crear el cobro. Inténtalo de nuevo.",
  push_limit: "Demasiados intentos a ese celular. Prueba en unos minutos.",
  store_limit: "La tienda recibió demasiados intentos. Prueba en unos minutos.",
  gateway_rejected: "No se creó ningún cobro. Si lo pediste al celular, revisa que tenga CoDi o paga con QR.",
  charges_disabled: "El cobro no está disponible ahora.",
  no_charge: "No se creó ningún cobro. Puedes intentarlo de nuevo.",
};

const TROUBLE = "Estamos teniendo problemas para confirmar. No pagues de nuevo.";
const UNREADABLE = "Algo salió mal al revisar tu pago. No pagues de nuevo; seguimos revisando.";
const ONE_MINUTE = 60;

function validProps(props: PagaqrCheckoutProps, basePath: string): boolean {
  return (
    typeof props.orderId === "string" &&
    props.orderId.length > 0 &&
    isPositiveSafeInteger(props.orderVersion) &&
    isPositiveSafeInteger(props.totalCentavos) &&
    typeof props.merchantName === "string" &&
    props.merchantName.trim().length > 0 &&
    isLocalBasePath(basePath)
  );
}

function browserFetch(...args: Parameters<typeof globalThis.fetch>) {
  return globalThis.fetch(...args);
}

function useSecondsLeft(expiresAt: number | undefined): number | undefined {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (expiresAt === undefined) return undefined;
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(interval);
  }, [expiresAt]);
  return expiresAt === undefined ? undefined : Math.max(0, Math.ceil((expiresAt - now) / 1_000));
}

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The single message the status region announces; it changes only on meaningful steps. */
function announcement(state: State, valid: boolean, secondsLeft: number | undefined): string {
  if (!valid) return "El pago no está disponible";
  if (state.trouble) return TROUBLE;
  const { view } = state;
  switch (view.kind) {
    case "loading":
      return "";
    case "choose":
      return state.notice ? NOTICES[state.notice] : "";
    case "preparing":
      return "Estamos preparando tu cobro";
    case "waiting":
      if (secondsLeft === 0) return "Confirmando con tu banco";
      if (secondsLeft !== undefined && secondsLeft <= ONE_MINUTE) return "Te queda un minuto para pagar";
      return "Esperando tu pago";
    case "confirming":
      return "Estamos confirmando con tu banco. No pagues de nuevo";
    case "unknown":
      return "Estamos revisando tu pago. No pagues de nuevo";
    case "paid":
      return "Pagado";
    case "expired":
      return "Este cobro ya no está activo";
    case "cancelled":
      return "Este pedido cambió";
    case "changed":
      return "Tu pedido cambió. Revisa el total antes de pagar";
    case "not_found":
      return "No encontramos este pedido";
    case "blocked":
      return "Este pedido no se puede cobrar";
    case "forbidden":
      return "No pudimos mostrar este pago";
  }
}

interface ViewProps {
  readonly state: State;
  readonly actions: PaymentActions;
  readonly basePath: string;
  readonly orderId: string;
  readonly secondsLeft: number | undefined;
  readonly heading: (text: string) => ReactNode;
  readonly onAction: () => void;
  readonly phonePrivacyNoticeId: string | undefined;
  readonly consentVersion: string | undefined;
}

function ChannelChoice({
  state,
  actions,
  heading,
  onAction,
  phonePrivacyNoticeId,
  consentVersion,
}: ViewProps) {
  const [pushOpen, setPushOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [agreedVersion, setAgreedVersion] = useState<string>();
  const consent = consentVersion !== undefined && agreedVersion === consentVersion;
  const fieldId = useId();
  const errorId = useId();
  const purposeId = useId();
  const allowPush = state.notice !== "push_limit" && consentVersion !== "";

  const payByQr = () => {
    setPhone("");
    setPushOpen(false);
    setInvalid(false);
    onAction();
    actions.pay({ channel: "qr" });
  };

  const sendPush = (event: FormEvent) => {
    event.preventDefault();
    if (consentVersion && !consent) return;
    const normalized = normalizePhone(phone);
    if (!normalized) {
      setInvalid(true);
      return;
    }
    setPhone("");
    setInvalid(false);
    onAction();
    setAgreedVersion(undefined);
    actions.pay({ channel: "push", phone: normalized }, consentVersion);
  };

  const describedBy = [phonePrivacyNoticeId ?? purposeId, invalid ? errorId : undefined]
    .filter(Boolean)
    .join(" ");
  return (
    <>
      {heading("¿Cómo quieres pagar?")}
      {state.notice ? <p className="pagaqr-notice">{NOTICES[state.notice]}</p> : null}
      <div className="pagaqr-options">
        <button
          type="button"
          className={state.lastChannel === "qr" ? "pagaqr-button pagaqr-button--last" : "pagaqr-button"}
          onClick={payByQr}
        >
          Pagar con QR
        </button>
        {allowPush ? (
          <button
            type="button"
            className={
              state.lastChannel === "push"
                ? "pagaqr-button pagaqr-button--secondary pagaqr-button--last"
                : "pagaqr-button pagaqr-button--secondary"
            }
            aria-expanded={pushOpen}
            onClick={() => {
              setPhone("");
              setInvalid(false);
              setAgreedVersion(undefined);
              setPushOpen(true);
            }}
          >
            Recibir el cobro en mi celular
          </button>
        ) : null}
      </div>
      {allowPush && pushOpen ? (
        <form className="pagaqr-push" onSubmit={sendPush} noValidate>
          {phonePrivacyNoticeId ? null : (
            <p id={purposeId} className="pagaqr-hint">
              Usamos tu celular solo para enviarte este cobro por CoDi
            </p>
          )}
          <label htmlFor={fieldId}>Tu celular</label>
          <input
            id={fieldId}
            type="tel"
            inputMode="numeric"
            autoComplete="off"
            value={phone}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            onChange={(event) => setPhone(event.target.value)}
          />
          {invalid ? (
            <p id={errorId} className="pagaqr-error">
              Escribe los 10 dígitos de tu celular, sin +52.
            </p>
          ) : null}
          {consentVersion ? (
            <label className="pagaqr-phone-consent">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => setAgreedVersion(event.target.checked ? consentVersion : undefined)}
              />
              Autorizo usar mi celular para enviar este cobro
            </label>
          ) : null}
          <button type="submit" className="pagaqr-button">
            Enviar el cobro
          </button>
        </form>
      ) : null}
    </>
  );
}

function Waiting({ state, actions, basePath, orderId, secondsLeft, heading, onAction }: ViewProps) {
  const view = state.view as Extract<View, { kind: "waiting" }>;
  if (secondsLeft === 0) {
    return (
      <>
        {heading("Confirmando con tu banco")}
        <p>Si ya pagaste, espera un momento. No pagues de nuevo.</p>
      </>
    );
  }
  const countdown =
    secondsLeft === undefined ? null : <p className="pagaqr-countdown">Vence en {clock(secondsLeft)}</p>;
  if (view.channel === "qr") {
    const revision = state.qrRevision;
    return (
      <>
        {heading("Escanea el código con la app de tu banco")}
        {state.qrBroken ? (
          <button
            type="button"
            className="pagaqr-button"
            onClick={() => {
              onAction();
              actions.reloadImage();
            }}
          >
            Recargar el código
          </button>
        ) : (
          <img
            key={revision}
            className="pagaqr-qr"
            src={qrUrl(basePath, orderId, revision)}
            alt="Código QR para pagar con CoDi"
            width={240}
            height={240}
            onError={() => actions.imageFailed(revision)}
          />
        )}
        {countdown}
        <p className="pagaqr-waiting">Esperando tu pago</p>
      </>
    );
  }
  return (
    <>
      {heading(view.channel === "push" ? "Revisa la app de tu banco" : "Esperando tu pago")}
      {view.channel === "push" ? <p>Te enviamos el cobro por CoDi. Acéptalo en la app de tu banco.</p> : null}
      {countdown}
      <p className="pagaqr-waiting">Esperando tu pago</p>
    </>
  );
}

function Body(props: ViewProps) {
  const { state, actions, heading, onAction } = props;
  switch (state.view.kind) {
    case "loading":
      return <>{heading("Revisando tu pago")}</>;
    case "choose":
      return <ChannelChoice {...props} />;
    case "preparing":
      return (
        <>
          {heading("Estamos preparando tu cobro")}
          {state.submitting ? (
            <button type="button" className="pagaqr-button" disabled aria-busy="true">
              Creando tu cobro
            </button>
          ) : (
            <p className="pagaqr-waiting">Un momento.</p>
          )}
        </>
      );
    case "waiting":
      return <Waiting {...props} />;
    case "confirming":
      return (
        <>
          {heading("Estamos confirmando con tu banco")}
          <p>No pagues de nuevo.</p>
        </>
      );
    case "unknown":
      return (
        <>
          {heading("Estamos revisando tu pago")}
          <p>No pagues de nuevo.</p>
        </>
      );
    case "paid":
      return (
        <>
          {heading("Pagado")}
          <p>Recibimos tu pago. Gracias.</p>
        </>
      );
    case "expired":
      return (
        <>
          {heading("Este cobro ya no está activo")}
          <p>Si ya pagaste, no vuelvas a pagar: contacta a la tienda.</p>
          <button
            type="button"
            className="pagaqr-button"
            onClick={() => {
              onAction();
              actions.checkAgain();
            }}
          >
            Generar otro cobro
          </button>
        </>
      );
    case "cancelled":
      return <>{heading("Este pedido cambió")}</>;
    case "changed":
      return (
        <>
          {heading("Tu pedido cambió")}
          <p>Revisa el total antes de pagar.</p>
          <button type="button" className="pagaqr-button" onClick={() => window.location.reload()}>
            Recargar la página
          </button>
        </>
      );
    case "not_found":
      return <>{heading("No encontramos este pedido")}</>;
    case "blocked":
      return <>{heading("Este pedido no se puede cobrar")}</>;
    case "forbidden":
      return (
        <>
          {heading("No pudimos mostrar este pago")}
          <p>Recarga la página.</p>
        </>
      );
  }
}

/**
 * The buyer's checkout: pays an order with CoDi, by a QR or by a charge sent to the phone, and
 * shows only what the store's payment routes report. It never sends an amount, never declares
 * a state on its own and keeps nothing in browser storage.
 */
export function PagaqrCheckout(props: PagaqrCheckoutProps) {
  const basePath = props.basePath ?? "/api/pagaqr";
  const valid = validProps(props, basePath);
  const [state, actions] = usePayment({
    enabled: valid,
    orderId: props.orderId,
    orderVersion: props.orderVersion,
    basePath,
    pollIntervalMs: props.pollIntervalMs ?? 3_000,
    fetch: props.fetch ?? browserFetch,
    onPaid: props.onPaid,
  });
  const secondsLeft = useSecondsLeft(state.view.kind === "waiting" ? state.expiresAt : undefined);
  const root = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const userAction = useRef(false);
  const focusInside = useRef(false);
  const titleId = useId();
  const privacyNoticeId = useId();
  const phoneNotice =
    props.phonePrivacyNotice && isLocalBasePath(props.phonePrivacyNotice.href)
      ? props.phonePrivacyNotice
      : undefined;

  const viewKey = valid ? `${state.view.kind}:${secondsLeft === 0 ? "late" : "on"}` : "unavailable";
  useEffect(() => {
    const active = document.activeElement;
    const lostFocus = focusInside.current && (!active || active === document.body);
    if (userAction.current || lostFocus) headingRef.current?.focus();
    userAction.current = false;
  }, [viewKey]);

  const heading = (text: string) => (
    <h2 id={titleId} ref={headingRef} tabIndex={-1} className="pagaqr-title">
      {text}
    </h2>
  );

  const message = announcement(state, valid, secondsLeft);
  return (
    <section
      ref={root}
      className="pagaqr-checkout"
      aria-labelledby={titleId}
      onFocus={() => {
        focusInside.current = true;
      }}
      onBlur={(event) => {
        if (!root.current?.contains(event.relatedTarget)) focusInside.current = false;
      }}
    >
      <dl className="pagaqr-summary">
        <div>
          <dt>Pagarás a:</dt>
          <dd>{props.merchantName}</dd>
          {props.merchantNotice ? <dd className="pagaqr-merchant-notice">{props.merchantNotice}</dd> : null}
        </div>
        <div>
          <dt>Total</dt>
          <dd className="pagaqr-amount">{valid ? formatCentavos(props.totalCentavos) : "—"}</dd>
        </div>
      </dl>
      {valid && phoneNotice ? (
        <p
          id={privacyNoticeId}
          className="pagaqr-hint pagaqr-privacy-notice"
          data-privacy-notice-version={phoneNotice.version}
        >
          {phoneNotice.summary} <a href={phoneNotice.href}>Aviso de privacidad integral</a>
        </p>
      ) : null}
      {valid ? (
        <Body
          state={state}
          actions={actions}
          basePath={basePath}
          orderId={props.orderId}
          phonePrivacyNoticeId={phoneNotice ? privacyNoticeId : undefined}
          consentVersion={props.phonePrivacyNotice?.requireConsent ? (phoneNotice?.version ?? "") : undefined}
          secondsLeft={secondsLeft}
          heading={heading}
          onAction={() => {
            userAction.current = true;
          }}
        />
      ) : (
        heading("El pago no está disponible")
      )}
      {valid && state.unreadable && !state.trouble ? <p className="pagaqr-notice">{UNREADABLE}</p> : null}
      <p role="status" aria-live="polite" className="pagaqr-status">
        {message}
      </p>
    </section>
  );
}

export type { Channel };
