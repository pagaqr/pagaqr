import { expectTypeOf, test } from "vitest";
import { PEY_MOCK_CONTRACT_VERSION, startPeyMock } from "@pagaqr/check/pey-mock";
import type { PeyMock, PeyMockOptions } from "@pagaqr/check/pey-mock";

test("the nominal public contract has the expected version and lifecycle", () => {
  expectTypeOf<typeof PEY_MOCK_CONTRACT_VERSION>().toEqualTypeOf<"0.1.0">();
  expectTypeOf(startPeyMock).toEqualTypeOf<(options?: PeyMockOptions) => Promise<PeyMock>>();
  expectTypeOf<PeyMock["close"]>().toEqualTypeOf<() => Promise<void>>();
  expectTypeOf<PeyMock["baseUrl"]>().toEqualTypeOf<string>();
  expectTypeOf<PeyMock["apiKey"]>().toEqualTypeOf<string>();
  expectTypeOf<PeyMock["webhookSecret"]>().toEqualTypeOf<string>();
});
