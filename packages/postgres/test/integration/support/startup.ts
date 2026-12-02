import type { PeyMock } from "@pagaqr/check/pey-mock";
import type { CreatePagaqrDeps } from "pagaqr/app";
import { PEY_PROFILE } from "pagaqr/pey";

export const MOCK_APPROVED_CLABE = "000000000000000000";

export function fixtureStartup(mock: Pick<PeyMock, "apiKey" | "webhookSecret">): CreatePagaqrDeps["startup"] {
  return {
    apiKey: mock.apiKey,
    profile: {
      ...PEY_PROFILE,
      officialBaseUrl: "https://api.pey.mx",
      testClabes: [MOCK_APPROVED_CLABE],
      testWebhookSecrets: [mock.webhookSecret],
    },
  };
}
