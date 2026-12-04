/** Version of the terms displayed when creating the order. */
export const ORDER_TERMS_VERSION = "2026-12-04";

export interface AcceptedOffer {
  readonly termsVersion: string;
  readonly totalCentavos: number;
}
