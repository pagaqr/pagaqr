import { createHmac, randomBytes } from "node:crypto";

export interface SessionPhoneObservation {
  readonly sessionId: string;
  readonly phone: string;
  readonly observedAtMs: number;
}

export interface SessionPhoneCounter {
  /**
   * Returns true when the fourth distinct phone crosses the rolling one-hour threshold.
   * A shared implementation must update atomically and hash identifiers before persisting them.
   */
  observe(input: SessionPhoneObservation): boolean | Promise<boolean>;
}

const HOUR_MS = 60 * 60_000;
const DETECTION_THRESHOLD = 4;
const MAX_SESSIONS = 1024;

export function createInstancePhoneCounter(): SessionPhoneCounter {
  // Local default: bounded per routes instance. Use a shared counter for cross-instance detection.
  const secret = randomBytes(32);
  const sessions = new Map<string, Map<string, number>>();
  const keyOf = (kind: string, value: string) =>
    createHmac("sha256", secret).update(kind).update("\0").update(value).digest("hex");
  return {
    observe({ sessionId, phone, observedAtMs }) {
      const session = keyOf("session", sessionId);
      const number = keyOf("phone", phone);
      const phones = sessions.get(session) ?? new Map<string, number>();
      for (const [key, seenAt] of phones) if (seenAt <= observedAtMs - HOUR_MS) phones.delete(key);
      const before = phones.size;
      phones.delete(number);
      phones.set(number, observedAtMs);
      // The four most recent distinct observations suffice to decide whether the threshold is active.
      if (phones.size > DETECTION_THRESHOLD) {
        const oldest = phones.keys().next().value;
        if (oldest !== undefined) phones.delete(oldest);
      }
      sessions.delete(session);
      sessions.set(session, phones);
      if (sessions.size > MAX_SESSIONS) {
        const oldest = sessions.keys().next().value;
        if (oldest !== undefined) sessions.delete(oldest);
      }
      return before < DETECTION_THRESHOLD && phones.size === DETECTION_THRESHOLD;
    },
  };
}
