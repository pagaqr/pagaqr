import { expect } from "vitest";
import {
  contractExamples,
  type ExampleName,
} from "../../../../packages/checkout-react/test/fixtures/contract-examples.js";

/**
 * Whether a response of the store's payment routes is exactly the example the buyer checkout builds its test double
 * from: status, the example's headers and the body. A date is compared as any valid ISO 8601 date.
 */
export async function expectContract(response: Response, name: ExampleName): Promise<void> {
  const example = contractExamples[name].response;
  expect(response.status, name).toBe(example.status);
  for (const [header, value] of Object.entries(example.headers)) {
    // The routes may add a charset to the media type; the type itself must match.
    if (header === "Content-Type") expect(response.headers.get(header), `${name} ${header}`).toContain(value);
    else expect(response.headers.get(header), `${name} ${header}`).toBe(value);
  }
  if (example.body === "png") {
    expect([...new Uint8Array(await response.arrayBuffer()).slice(1, 4)], name).toEqual([0x50, 0x4e, 0x47]);
    return;
  }
  const body = (await response.json()) as Record<string, unknown>;
  const expected = example.body as Record<string, unknown>;
  expect(Object.keys(body).sort(), name).toEqual(Object.keys(expected).sort());
  for (const [key, value] of Object.entries(expected)) {
    if (key === "expiresAt")
      expect(Number.isNaN(Date.parse(String(body[key]))), `${name} ${key}`).toBe(false);
    else expect(body[key], `${name} ${key}`).toEqual(value);
  }
}
