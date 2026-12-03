import { act, cleanup, render } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, vi } from "vitest";
import { PagaqrCheckout } from "../../src/index.js";
import { createContractDouble, type Reply } from "./contract-double.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// Testing Library drains pending work with a zero timeout and only advances fake timers it
// recognises as Jest's. Vitest's fake clock has the same shape, so it is exposed under that name.
(globalThis as { jest?: unknown }).jest = { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) };

export const ORDER_ID = "AbCdEfGhIjKlMnOpQrStUv";
export const CANARY = "5512345678";
export const BASE_PROPS = {
  orderId: ORDER_ID,
  orderVersion: 3,
  merchantName: "Café Origen S.A. de C.V.",
  totalCentavos: 29950,
} as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(new Date("2026-12-08T18:00:00.000Z"));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
});

/** Lets pending promises and timers up to `ms` from now run inside React's act. */
export async function settle(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

type Props = Partial<ComponentProps<typeof PagaqrCheckout>>;

/** Renders the checkout with the replies its first requests get, queued before it mounts. */
export function renderCheckout(replies: readonly Reply[] = [], props: Props = {}) {
  const double = createContractDouble();
  double.respondWith(...replies);
  const user = userEvent.setup({ delay: null });
  const view = render(<PagaqrCheckout {...BASE_PROPS} fetch={double.fetch} {...props} />);
  return { double, user, ...view };
}

export function posts(double: ReturnType<typeof createContractDouble>) {
  return double.requests.filter((request) => request.method === "POST");
}

export function gets(double: ReturnType<typeof createContractDouble>) {
  return double.requests.filter((request) => request.method === "GET");
}
