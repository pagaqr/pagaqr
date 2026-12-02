import { describe, expect, test } from "vitest";
import { validateConfig } from "../../src/core/config.js";

// Synthetic values, recognizable in logs. The CLABEs carry a valid check digit.
const SECRET_24 = "whsec_AAECAwQFBgcICQoLDA0ODxAREhMUFRYX"; // 24 bytes
const SECRET_23 = "whsec_AAECAwQFBgcICQoLDA0ODxAREhMUFRY="; // 23 bytes
const TEST_SECRET = "whsec_cGFnYXFyLXRlc3Qtc2VjcmV0LTAwMDEh"; // listed as a test secret by the profile
const APPROVED_CLABE = "002180000118359710";
const TEST_CLABE = "646180000000000012"; // listed as a test CLABE by the profile
const OTHER_VALID_CLABE = "012345678901234568";

const PROFILE = {
  payableTypeByChannel: { qr: "CODI_QR", push: "CODI_PUSH" },
  officialBaseUrl: "https://api.gateway.example",
  testClabes: [TEST_CLABE],
  testWebhookSecrets: [TEST_SECRET],
};

function productionConfig(): Record<string, unknown> {
  return {
    environment: "production",
    gatewayBaseUrl: "https://api.gateway.example",
    webhookSecrets: [SECRET_24],
    bankAccountId: "ba-1",
    clabe: APPROVED_CLABE,
    approvedClabe: APPROVED_CLABE,
    pushExpirationSeconds: 360,
    qrExpirationSeconds: 360,
  };
}

/** The violation codes of the production reference after `change`. */
function codes(change: (c: Record<string, unknown>) => void = () => {}) {
  const config = productionConfig();
  change(config);
  const result = validateConfig(config, PROFILE);
  return result.ok ? [] : result.violations.map((v) => v.code);
}

describe("config", () => {
  test("accepts a complete production configuration", () => {
    expect(validateConfig(productionConfig(), PROFILE)).toMatchObject({ ok: true });
  });

  test("requires at least one Standard Webhooks secret of 24 to 64 bytes", () => {
    expect(codes((c) => (c["webhookSecrets"] = []))).toEqual(["no_webhook_secret"]);
    expect(codes((c) => delete c["webhookSecrets"])).toEqual(["no_webhook_secret"]);
    expect(codes((c) => (c["webhookSecrets"] = ["secret"]))).toEqual(["invalid_webhook_secret"]);
    expect(codes((c) => (c["webhookSecrets"] = ["whsec_not base64!"]))).toEqual(["invalid_webhook_secret"]);
    expect(codes((c) => (c["webhookSecrets"] = [SECRET_23]))).toEqual(["invalid_webhook_secret"]);
    expect(codes((c) => (c["webhookSecrets"] = [SECRET_24]))).toEqual([]);
    expect(codes((c) => (c["webhookSecrets"] = [`whsec_${"A".repeat(86)}==`]))).toEqual([]); // 64 bytes
    expect(codes((c) => (c["webhookSecrets"] = [`whsec_${"A".repeat(87)}=`]))).toEqual([
      "invalid_webhook_secret",
    ]); // 65 bytes
  });

  test("production refuses a webhook secret the provider publishes for tests", () => {
    expect(codes((c) => (c["webhookSecrets"] = [TEST_SECRET]))).toEqual(["test_secret_in_production"]);
    expect(codes((c) => (c["webhookSecrets"] = [SECRET_24, TEST_SECRET]))).toEqual([
      "test_secret_in_production",
    ]);
    expect(
      codes((c) => {
        c["environment"] = "test";
        c["webhookSecrets"] = [TEST_SECRET];
      }),
    ).toEqual([]);
  });

  test("production only talks to the gateway's official URL", () => {
    expect(codes((c) => (c["gatewayBaseUrl"] = "http://localhost:4010"))).toEqual(["unofficial_gateway_url"]);
    expect(codes((c) => (c["gatewayBaseUrl"] = "https://api.gateway.example/"))).toEqual([
      "unofficial_gateway_url",
    ]);
    expect(
      codes((c) => {
        c["environment"] = "test";
        c["gatewayBaseUrl"] = "http://localhost:4010";
      }),
    ).toEqual([]);
  });

  test("names the bank account the payments must reach", () => {
    expect(codes((c) => (c["bankAccountId"] = ""))).toEqual(["missing_bank_account"]);
    expect(codes((c) => delete c["bankAccountId"])).toEqual(["missing_bank_account"]);
    expect(
      codes((c) => {
        c["environment"] = "test";
        c["bankAccountId"] = "";
      }),
    ).toEqual(["missing_bank_account"]);
  });

  test("production requires the approved CLABE, valid and never a test one", () => {
    expect(codes((c) => (c["clabe"] = APPROVED_CLABE.slice(0, 17)))).toContain("invalid_clabe");
    expect(codes((c) => (c["clabe"] = APPROVED_CLABE.slice(0, 17) + "1"))).toContain("invalid_clabe");
    expect(codes((c) => (c["clabe"] = "00218000011835971a"))).toContain("invalid_clabe");
    expect(codes((c) => delete c["clabe"])).toContain("invalid_clabe");
    expect(codes((c) => (c["clabe"] = "002010077777777771"))).toEqual(["clabe_not_approved"]); // a published valid CLABE
    expect(codes((c) => (c["clabe"] = OTHER_VALID_CLABE))).toEqual(["clabe_not_approved"]);
    expect(
      codes((c) => {
        c["environment"] = "test";
        c["clabe"] = TEST_CLABE;
        c["approvedClabe"] = TEST_CLABE;
      }),
    ).toEqual([]);
  });

  // Breaks with: checking the provider's test CLABE only outside production.
  test("production refuses the provider's test CLABE", () => {
    expect(
      codes((c) => {
        c["clabe"] = TEST_CLABE;
        c["approvedClabe"] = TEST_CLABE;
      }),
    ).toEqual(["test_clabe_in_production"]);
  });

  test("every charge expires after 360 seconds or more", () => {
    expect(codes((c) => (c["pushExpirationSeconds"] = 359))).toEqual(["expiration_too_short"]);
    expect(codes((c) => (c["qrExpirationSeconds"] = 359))).toEqual(["expiration_too_short"]);
    expect(codes((c) => (c["pushExpirationSeconds"] = 360.5))).toEqual(["expiration_too_short"]);
    expect(codes((c) => delete c["qrExpirationSeconds"])).toEqual(["expiration_too_short"]);
    expect(codes((c) => (c["pushExpirationSeconds"] = 3600))).toEqual([]);
  });

  test("reports every violation at once", () => {
    expect(
      codes((c) => {
        c["skipSignature"] = true;
        c["bankAccountId"] = "";
        c["pushExpirationSeconds"] = 10;
      }),
    ).toEqual(["unknown_key", "missing_bank_account", "expiration_too_short"]);
  });

  // Review of the configuration: an environment the SDK does not know must not skip production checks.
  test("the environment is production or test, exactly", () => {
    expect(
      codes((c) => {
        c["environment"] = "PRODUCTION";
        c["gatewayBaseUrl"] = "http://localhost:4010";
      }),
    ).toEqual(["invalid_environment"]);
    expect(codes((c) => delete c["environment"])).toEqual(["invalid_environment"]);
    expect(codes((c) => (c["environment"] = "prod"))).toEqual(["invalid_environment"]);
  });

  test("a webhook secret list with anything that is not text is invalid", () => {
    expect(codes((c) => (c["webhookSecrets"] = [SECRET_24, 42]))).toEqual(["invalid_webhook_secret"]);
    expect(codes((c) => (c["webhookSecrets"] = "whsec_x"))).toEqual(["no_webhook_secret"]);
  });

  test("refuses any key it does not know, so a skip flag cannot exist", () => {
    expect(codes((c) => (c["skipSignature"] = true))).toEqual(["unknown_key"]);
    const result = validateConfig({ ...productionConfig(), simulateWebhook: "/simulate" }, PROFILE);
    expect(result.ok ? [] : result.violations).toEqual([{ code: "unknown_key", key: "simulateWebhook" }]);
  });

  test("the acceptance contract for configuration holds", async () => {
    const { validateConfig } = await import("../../src/core/config.js");
    const codes = (change: (c: Record<string, unknown>) => void) => {
      const config = productionConfig();
      change(config);
      const result = validateConfig(config, PROFILE);
      return result.ok ? [] : result.violations.map((v) => v.code);
    };

    expect(validateConfig(productionConfig(), PROFILE)).toMatchObject({ ok: true });
    expect(codes((c) => (c["skipSignature"] = true))).toEqual(["unknown_key"]);
    expect(codes((c) => (c["webhookSecrets"] = []))).toEqual(["no_webhook_secret"]);
    expect(codes((c) => (c["webhookSecrets"] = ["secret"]))).toEqual(["invalid_webhook_secret"]);
    expect(codes((c) => (c["webhookSecrets"] = [SECRET_23]))).toEqual(["invalid_webhook_secret"]);
    expect(codes((c) => (c["webhookSecrets"] = [TEST_SECRET]))).toEqual(["test_secret_in_production"]);
    expect(
      codes((c) => {
        c["environment"] = "test";
        c["webhookSecrets"] = [TEST_SECRET];
      }),
    ).toEqual([]);
    expect(codes((c) => (c["gatewayBaseUrl"] = "http://localhost:4010"))).toEqual(["unofficial_gateway_url"]);
    expect(
      codes((c) => {
        c["environment"] = "test";
        c["gatewayBaseUrl"] = "http://localhost:4010";
      }),
    ).toEqual([]);
    expect(codes((c) => (c["bankAccountId"] = ""))).toEqual(["missing_bank_account"]);
    expect(codes((c) => (c["clabe"] = APPROVED_CLABE.slice(0, 17)))).toContain("invalid_clabe");
    expect(codes((c) => (c["clabe"] = APPROVED_CLABE.slice(0, 17) + "1"))).toContain("invalid_clabe");
    expect(codes((c) => (c["clabe"] = OTHER_VALID_CLABE))).toEqual(["clabe_not_approved"]);
    expect(
      codes((c) => {
        c["clabe"] = TEST_CLABE;
        c["approvedClabe"] = TEST_CLABE;
      }),
    ).toEqual(["test_clabe_in_production"]);
    expect(codes((c) => (c["pushExpirationSeconds"] = 359))).toEqual(["expiration_too_short"]);
    expect(codes((c) => (c["qrExpirationSeconds"] = 359))).toEqual(["expiration_too_short"]);
    expect(
      codes((c) => {
        c["skipSignature"] = true;
        c["bankAccountId"] = "";
        c["pushExpirationSeconds"] = 10;
      }),
    ).toHaveLength(3);
  });
});
