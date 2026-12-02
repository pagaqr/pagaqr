export const CAPTURE_PATH = "/api/pey-capture";
export const MAX_BODY_BYTES = 65_536;

export type SignedHeaders = Record<"webhook-id" | "webhook-timestamp" | "webhook-signature", string>;
export type CaptureOutcome = "stored" | "duplicate" | "anomaly" | "closed";

export interface CaptureRecord {
  campaignId: string;
  webhookId: string;
  receivedAt: Date;
  fingerprint: Buffer;
  envelope: Buffer;
}

export interface CaptureStore {
  save(record: CaptureRecord): Promise<CaptureOutcome>;
}

export interface CaptureEvent {
  evento: "pey_capture";
  resultado: string;
  ms: number;
  webhook_id?: string;
  error?: { name: "CaptureStorageError" | "CaptureEncryptionError" | "CaptureReadError" };
}

export interface ReceiverOptions {
  campaignId: string;
  webhookSecrets: readonly string[];
  publicKey: CryptoKey;
  fingerprintKey: Buffer;
  store: CaptureStore;
  clock?: () => number;
  log?: (event: CaptureEvent) => void;
}
