import type { exportOrderEvidence } from "@pagaqr/postgres";
import type { OrderId } from "pagaqr";

type OrderEvidence = NonNullable<Awaited<ReturnType<typeof exportOrderEvidence>>>;
type BeneficiaryEvidence =
  | { readonly status: "unavailable" }
  | {
      readonly status: "verified";
      readonly reference: string;
    };

interface DossierLink {
  readonly merchant: string;
  readonly caseRef: string;
  readonly occupationRef?: string;
  readonly beneficiary: BeneficiaryEvidence;
}

interface MerchantScope {
  readonly merchant: string;
  readonly authorize: (order: OrderId) => boolean | Promise<boolean>;
  readonly read: (order: OrderId) => Promise<OrderEvidence | undefined>;
  readonly readDossier: (order: OrderId) => Promise<DossierLink | undefined>;
}

interface Selection {
  readonly from: Date;
  readonly until: Date;
  readonly orders: readonly OrderId[];
}

const opaqueRef = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

function projectDossier(scope: MerchantScope, record: DossierLink | undefined) {
  if (!(record && record.merchant === scope.merchant)) return null;
  if (
    !opaqueRef.test(record.caseRef) ||
    (record.occupationRef !== undefined && !opaqueRef.test(record.occupationRef))
  ) {
    throw new RangeError("Merchant dossier links must be opaque references");
  }
  const beneficiary = record.beneficiary;
  if (beneficiary.status === "verified" && !opaqueRef.test(beneficiary.reference)) {
    throw new RangeError("Beneficiary evidence needs an opaque reference");
  }
  return {
    caseRef: record.caseRef,
    ...(record.occupationRef === undefined ? {} : { occupationRef: record.occupationRef }),
    beneficiary:
      beneficiary.status === "verified"
        ? { status: "verified" as const, reference: beneficiary.reference }
        : { status: "unavailable" as const },
  };
}

/** Bounded, operator-only projection. A payment does not establish a customer's identity. */
export async function exportMerchantEvidence(input: Selection, scope: MerchantScope) {
  const { from, until, orders } = input;
  if (
    !opaqueRef.test(scope.merchant) ||
    !Number.isFinite(from.getTime()) ||
    !(until > from) ||
    orders.length > 200
  ) {
    throw new RangeError("Invalid merchant evidence selection");
  }
  const inPeriod = (time: Date) => time >= from && time < until;
  const payments = [];
  const seen = new Set<string>();
  for (const orderId of [...new Set(orders)].sort()) {
    if (!(await scope.authorize(orderId))) continue;
    const proof = await scope.read(orderId);
    const payment = proof?.evidence.confirmation;
    if (
      !proof ||
      proof.evidence.orderId !== orderId ||
      !payment ||
      !inPeriod(payment.confirmedAt) ||
      seen.has(payment.transactionId)
    )
      continue;
    seen.add(payment.transactionId);

    payments.push({
      orderId,
      transactionId: payment.transactionId,
      amount: payment.amount,
      at: payment.confirmedAt,
      evidenceSha256: proof.integrity.sha256,
      dossier: projectDossier(scope, await scope.readDossier(orderId)),
      signals: proof.evidence.incidents
        .filter((item) => inPeriod(item.recordedAt))
        .map((item) => ({
          reason: item.reason,
          incidentId: item.incidentId,
          at: item.recordedAt,
        })),
    });
  }
  return { merchant: scope.merchant, from, until, payments };
}
