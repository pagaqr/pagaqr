import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import { exportMerchantEvidence } from "../../src/store/merchant-evidence";
import type { OrderId } from "pagaqr";
import type { exportOrderEvidence } from "@pagaqr/postgres";

type Evidence = NonNullable<Awaited<ReturnType<typeof exportOrderEvidence>>>;
const at = new Date("2026-12-04T20:00:00Z");
const owned = "known-order" as OrderId;
const outside = "outside-order" as OrderId;

test("scopes merchant payment signals to authorized dossiers and the observed period", async () => {
  const dossier = {
    caseRef: randomUUID(),
    occupationRef: randomUUID(),
    beneficiary: { status: "unavailable" as const },
  };
  const merchant = randomUUID();
  const proof = {
    evidence: {
      orderId: owned,
      confirmation: { amount: 105, transactionId: "synthetic-payment", confirmedAt: at },
      incidents: [{ reason: "late_payment", incidentId: "one", recordedAt: at }],
    },
    integrity: { sha256: "a".repeat(64) },
  } as unknown as Evidence;
  const associatedDossier = { merchant, ...dossier };
  const read = vi.fn<(orderId: OrderId) => Promise<Evidence>>(() => Promise.resolve(proof));
  const readDossier = vi.fn<(orderId: OrderId) => Promise<typeof associatedDossier>>(() =>
    Promise.resolve(associatedDossier),
  );
  const scope = { merchant, authorize: (orderId: OrderId) => orderId === owned, read, readDossier };
  const input = { from: at, until: new Date(at.getTime() + 60_000), orders: [outside, owned, owned] };
  const expected = {
    merchant,
    from: input.from,
    until: input.until,
    payments: [
      {
        orderId: owned,
        transactionId: "synthetic-payment",
        amount: 105,
        at,
        evidenceSha256: "a".repeat(64),
        dossier,
        signals: [{ reason: "late_payment", incidentId: "one", at }],
      },
    ],
  };
  expect(await exportMerchantEvidence(input, scope)).toEqual(expected);
  expect(read.mock.calls).toEqual([[owned]]);
  expect(readDossier.mock.calls).toEqual([[owned]]);
  expect(await exportMerchantEvidence(input, scope)).toEqual(expected);
  expect(await exportMerchantEvidence({ ...input, from: new Date(at.getTime() + 1) }, scope)).toMatchObject({
    payments: [],
  });
  expect(
    await exportMerchantEvidence(input, {
      ...scope,
      readDossier: () => Promise.resolve({ ...dossier, merchant: randomUUID() }),
    }),
  ).toMatchObject({ payments: [{ dossier: null }] });
  expect(
    await exportMerchantEvidence(input, { ...scope, readDossier: () => Promise.resolve(undefined) }),
  ).toMatchObject({ payments: [{ dossier: null }] });
  await expect(
    exportMerchantEvidence(
      { ...input, orders: Array.from({ length: 201 }, (_, i) => ("order-" + String(i)) as OrderId) },
      scope,
    ),
  ).rejects.toThrow("Invalid merchant evidence selection");
});
