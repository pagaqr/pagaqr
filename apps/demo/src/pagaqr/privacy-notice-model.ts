import "server-only";

export interface StorePrivacyNotice {
  readonly heading: string;
  readonly identity: string;
  readonly summary: string;
  readonly details: string;
  readonly contact: string;
  readonly version: string;
  readonly change?: readonly [string, string];
}
