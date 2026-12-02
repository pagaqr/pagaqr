import { describe, expect, test } from "vitest";
import { PROFILES, resolveProfile, runnerOverride, workersFor } from "../setup/execution-profiles.js";

describe("execution profiles", () => {
  test("without TEST_PROFILE the profile is ligero", () => {
    expect(resolveProfile({})).toBe("ligero");
  });

  test("TEST_PROFILE selects each valid profile", () => {
    for (const profile of PROFILES) expect(resolveProfile({ TEST_PROFILE: profile })).toBe(profile);
  });

  test("an unknown profile fails and names the valid ones", () => {
    expect(() => resolveProfile({ TEST_PROFILE: "turbo" })).toThrow(/rapido.*eficiente.*ligero/);
  });

  test("a profile name that is not exact fails instead of being guessed", () => {
    expect(() => resolveProfile({ TEST_PROFILE: "Ligero" })).toThrow();
  });

  test("ligero uses fewer workers than eficiente, and eficiente fewer than rapido", () => {
    const env = {};
    const ligero = workersFor("unit", { ...env, TEST_PROFILE: "ligero" }, 32);
    const eficiente = workersFor("unit", { ...env, TEST_PROFILE: "eficiente" }, 32);
    const rapido = workersFor("unit", { ...env, TEST_PROFILE: "rapido" }, 32);
    expect(ligero).toBeLessThan(eficiente);
    expect(eficiente).toBeLessThan(rapido);
  });

  test("VITEST_MAX_WORKERS wins over the profile", () => {
    expect(workersFor("unit", { TEST_PROFILE: "rapido", VITEST_MAX_WORKERS: "3" }, 32)).toBe(3);
  });

  test("workers are capped at cores minus one, never below one", () => {
    expect(workersFor("unit", { TEST_PROFILE: "rapido" }, 3)).toBe(2);
    expect(workersFor("unit", { TEST_PROFILE: "rapido" }, 1)).toBe(1);
  });

  test("an invalid profile fails even when VITEST_MAX_WORKERS is set", () => {
    expect(() => workersFor("unit", { TEST_PROFILE: "turbo", VITEST_MAX_WORKERS: "2" }, 32)).toThrow(
      /rapido.*eficiente.*ligero/,
    );
  });

  test("VITEST_MAX_WORKERS is also capped at cores minus one", () => {
    expect(workersFor("unit", { VITEST_MAX_WORKERS: "12" }, 3)).toBe(2);
  });

  test("the override handed to the runner is the capped value", () => {
    expect(runnerOverride({ VITEST_MAX_WORKERS: "12" }, 3)).toBe("2");
    expect(runnerOverride({}, 3)).toBeUndefined();
  });

  test("an invalid VITEST_MAX_WORKERS fails instead of being ignored", () => {
    expect(() => workersFor("unit", { VITEST_MAX_WORKERS: "0" }, 32)).toThrow();
    expect(() => workersFor("unit", { VITEST_MAX_WORKERS: "dos" }, 32)).toThrow();
  });
});
