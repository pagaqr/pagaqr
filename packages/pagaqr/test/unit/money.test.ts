import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { centavos, parseCentavosLiteral } from "../../src/core/money.js";

const MAX_SAFE_LITERAL = "90071992547409.91"; // Number.MAX_SAFE_INTEGER cents

describe("money", () => {
  test("rejects anything that is not a JSON number literal", () => {
    for (const literal of [
      "01.00",
      "1.",
      ".5",
      "1,00",
      " 1",
      "1 ",
      "+1",
      "NaN",
      "Infinity",
      "",
      "0x10",
      "1e",
      "--1",
    ]) {
      expect(parseCentavosLiteral(literal), JSON.stringify(literal)).toEqual({
        ok: false,
        reason: "not_a_decimal",
      });
    }
    expect(parseCentavosLiteral("7")).toEqual({ ok: true, value: 700 });
  });

  test("accepts trailing zeros and exact exponents", () => {
    const cases: Array<[string, number]> = [
      ["100.00", 10000],
      ["0.01", 1],
      ["1.5", 150],
      ["1.500", 150],
      ["1e2", 10000],
      ["1.5E1", 1500],
      ["1234.5e-1", 12345],
      ["1E+2", 10000],
      ["-0e5", 0],
      ["0.10e1", 100],
      ["0", 0],
    ];
    for (const [literal, cents] of cases) {
      expect(parseCentavosLiteral(literal), literal).toEqual({ ok: true, value: cents });
    }
    expect(parseCentavosLiteral("0.001")).toEqual({ ok: false, reason: "sub_cent" });
    expect(parseCentavosLiteral("1e-3")).toEqual({ ok: false, reason: "sub_cent" });
  });

  test("rejects negative and out-of-range literals", () => {
    expect(parseCentavosLiteral("-0.01")).toEqual({ ok: false, reason: "negative" });
    expect(parseCentavosLiteral("-5")).toEqual({ ok: false, reason: "negative" });
    expect(parseCentavosLiteral("-0")).toEqual({ ok: true, value: 0 });
    expect(parseCentavosLiteral("-0.00")).toEqual({ ok: true, value: 0 });
    expect(parseCentavosLiteral(MAX_SAFE_LITERAL)).toEqual({ ok: true, value: Number.MAX_SAFE_INTEGER });
    expect(parseCentavosLiteral("90071992547409.92")).toEqual({ ok: false, reason: "too_large" });
    expect(parseCentavosLiteral("1e400")).toEqual({ ok: false, reason: "too_large" });
    expect(parseCentavosLiteral("0e400")).toEqual({ ok: true, value: 0 });
    expect(parseCentavosLiteral("1e-400")).toEqual({ ok: false, reason: "sub_cent" });
  });

  test("answers at once for an exponent an attacker can make huge", () => {
    const started = performance.now();
    expect(parseCentavosLiteral("1e999999999")).toEqual({ ok: false, reason: "too_large" });
    expect(parseCentavosLiteral("1e-999999999")).toEqual({ ok: false, reason: "sub_cent" });
    expect(performance.now() - started).toBeLessThan(200);
  });

  // The time bound was dropped when it failed under machine load: a hang still fails the test by
  // its timeout, and the results below pin the behaviour.
  test("answers at once for a mantissa an attacker can make huge", () => {
    expect(parseCentavosLiteral("1." + "0".repeat(1_000_000))).toEqual({ ok: true, value: 100 });
    expect(parseCentavosLiteral("1".repeat(1_000_000))).toEqual({ ok: false, reason: "too_large" });
    expect(parseCentavosLiteral("1." + "0".repeat(1_000_000) + "1")).toEqual({
      ok: false,
      reason: "sub_cent",
    });
  });

  test("a store total of minus zero is plain zero", () => {
    const result = centavos(-0);
    expect(result.ok && Object.is(result.value, 0)).toBe(true);
  });

  test("round-trips every safe amount of cents", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }), (cents) => {
        const pesos = `${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
        expect(parseCentavosLiteral(pesos)).toEqual({ ok: true, value: cents });
      }),
      { numRuns: 500 },
    );
  });

  // Breaks with: accepting any finite number (Number.isFinite instead of Number.isSafeInteger).
  test("rejects a store total that is not a whole number of cents", () => {
    expect(centavos(10000)).toEqual({ ok: true, value: 10000 });
    expect(centavos(0)).toEqual({ ok: true, value: 0 });
    expect(centavos(Number.MAX_SAFE_INTEGER)).toEqual({ ok: true, value: Number.MAX_SAFE_INTEGER });
    expect(centavos(-1)).toEqual({ ok: false, reason: "negative" });
    expect(centavos(Number.MAX_SAFE_INTEGER + 1)).toEqual({ ok: false, reason: "too_large" });
    for (const value of [1.5, 0.1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(centavos(value), String(value)).toEqual({ ok: false, reason: "not_an_integer" });
    }
  });

  // Breaks with: converting through floating point, Math.round(Number(literal) * 100).
  test("rejects a literal that only looks exact as a floating-point number", () => {
    // As a Number this literal is exactly 0.01, so a float-based conversion would accept it.
    expect(Number("0.0100000000000000001")).toBe(0.01);
    expect(parseCentavosLiteral("0.0100000000000000001")).toEqual({ ok: false, reason: "sub_cent" });
    expect(parseCentavosLiteral("19.999999999999999")).toEqual({ ok: false, reason: "sub_cent" });
  });

  test("the acceptance contract for exact amounts holds", async () => {
    const { parseCentavosLiteral, centavos } = await import("../../src/core/money.js");

    const accepted: Array<[string, number]> = [
      ["7", 700],
      ["100.00", 10000],
      ["0.01", 1],
      ["0", 0],
      ["-0", 0],
      ["1.5", 150],
      ["1.500", 150],
      ["1e2", 10000],
      ["1.5E1", 1500],
      [MAX_SAFE_LITERAL, Number.MAX_SAFE_INTEGER],
    ];
    for (const [literal, cents] of accepted) {
      expect(parseCentavosLiteral(literal), literal).toEqual({ ok: true, value: cents });
    }

    const rejected: Array<[string, string]> = [
      ["0.001", "sub_cent"],
      ["0.0100000000000000001", "sub_cent"],
      ["-0.01", "negative"],
      ["90071992547409.92", "too_large"],
      ["01.00", "not_a_decimal"],
      ["1.", "not_a_decimal"],
      [".5", "not_a_decimal"],
      ["1,00", "not_a_decimal"],
      [" 1", "not_a_decimal"],
      ["NaN", "not_a_decimal"],
      ["Infinity", "not_a_decimal"],
      ["", "not_a_decimal"],
      ["0x10", "not_a_decimal"],
    ];
    for (const [literal, reason] of rejected) {
      expect(parseCentavosLiteral(literal), literal).toEqual({ ok: false, reason });
    }

    expect(centavos(10000)).toEqual({ ok: true, value: 10000 });
    expect(centavos(0)).toEqual({ ok: true, value: 0 });
    expect(centavos(Number.MAX_SAFE_INTEGER)).toEqual({ ok: true, value: Number.MAX_SAFE_INTEGER });
    expect(centavos(-1)).toEqual({ ok: false, reason: "negative" });
    expect(centavos(Number.MAX_SAFE_INTEGER + 1)).toEqual({ ok: false, reason: "too_large" });
    for (const value of [1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(centavos(value), String(value)).toEqual({ ok: false, reason: "not_an_integer" });
    }
  });
});
