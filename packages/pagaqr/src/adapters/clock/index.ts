import type { ClockPort } from "../../ports/outbound.js";

export const systemClock: ClockPort = {
  now: () => new Date(),
};
