import { expectTypeOf, test } from "vitest";
import type {
  ClockPort,
  LoggerPort,
  PaymentGatewayPort,
  SafeLogger,
  StartupValidationInput,
  StartupViolation,
  systemClock,
  validateStartup,
} from "../../src/index.js";

test("exposes the startup contract through the server entry", () => {
  expectTypeOf<typeof validateStartup>().toEqualTypeOf<
    (input: StartupValidationInput) => Promise<readonly StartupViolation[]>
  >();
  expectTypeOf<StartupValidationInput["getBankAccount"]>().toEqualTypeOf<
    PaymentGatewayPort["getBankAccount"]
  >();
  expectTypeOf<typeof systemClock>().toEqualTypeOf<ClockPort>();
  expectTypeOf<SafeLogger>().toExtend<LoggerPort>();
});
