import pg from "pg";
import { databaseProfile } from "../src/store/database-profile.ts";
import { purgeContractDefaults, recordContractDefault } from "../src/store/contract-defaults.ts";
import { toOrderId } from "../src/store/order-id.ts";
import {
  blockBuyerAccess,
  purgeBlockedBuyerLinks,
  rectifyBuyerLink,
  releaseBuyerHold,
  stopPhoneUse,
} from "../src/store/privacy-blocks.ts";
import { recordPrivacyDetermination, recordPrivacyRequest } from "../src/store/privacy-cases.ts";
import { applyPrivacyCancellation, recordCancellationNotice } from "../src/store/privacy-cancellation.ts";
import { reviewCancellation } from "../src/store/privacy-cancellation-review.ts";
import { listOrderSupport, readPrivateOrderEvidence } from "../src/store/privacy-evidence.ts";
import { recordCopyExerciseFollowup, recordSecurityReview } from "../src/store/security-review.ts";

const localDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Mexico_City",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const actions = new Map(
  Object.entries({
    block: {
      fields: ["orderId", "caseId", "verifiedOwner", "until"],
      optional: ["basis"],
      run: (pool, input, at) => blockBuyerAccess(pool, { ...input, at, until: new Date(input.until) }),
    },
    purge: { fields: [], run: (pool, _input, at) => purgeBlockedBuyerLinks(pool, at) },
    "support-cases": { fields: ["after"], run: (pool, input) => listOrderSupport(pool, input.after) },
    evidence: { fields: ["orderId"], run: (pool, input) => readPrivateOrderEvidence(pool, input.orderId) },
    "stop-phone": {
      fields: ["orderId", "caseId", "verifiedOwner", "reason"],
      run: (pool, input, at) => stopPhoneUse(pool, { ...input, at }),
    },
    rectify: {
      fields: ["orderId", "caseId", "verifiedOwner", "correctedOwner"],
      run: (pool, input, at) => rectifyBuyerLink(pool, { ...input, at }),
    },
    "release-hold": {
      fields: ["orderId", "caseId", "releaseCaseId"],
      run: (pool, input, at) => releaseBuyerHold(pool, { ...input, at }),
    },
    "record-contract-default": {
      fields: ["orderId", "caseId", "occurredOn"],
      run: (pool, input, at) => recordContractDefault(pool, { ...input, reviewedOn: localDay.format(at) }),
    },
    "purge-contract-defaults": {
      fields: [],
      run: (pool, _input, at) => purgeContractDefaults(pool, localDay.format(at)),
    },
    "apply-cancellation": {
      fields: ["orderId", "caseId", "verifiedOwner", "basisRef", "periodFrom", "period", "unit"],
      run: (pool, input, at) => applyPrivacyCancellation(pool, { ...input, at }),
    },
    "reapply-cancellation": {
      fields: ["orderId", "caseId", "verifiedOwner", "basisRef", "periodFrom", "period", "unit", "decidedAt"],
      run: (pool, input) => applyPrivacyCancellation(pool, { ...input, at: new Date(input.decidedAt) }),
    },
    "record-cancellation-notice": {
      fields: ["caseId", "communicationRef"],
      run: (pool, input, at) => recordCancellationNotice(pool, { ...input, at }),
    },
    "review-cancellation": {
      fields: ["caseId", "verifiedOwner"],
      run: (pool, input, at) =>
        reviewCancellation(pool, {
          ...input,
          at,
          phoneKeySecret: process.env["PAGAQR_PHONE_KEY_SECRET"] ?? "",
        }),
    },
    "review-signal": {
      fields: ["caseId", "signal"],
      run: (pool, input, at) => recordSecurityReview(pool, { ...input, at }),
    },
    "verify-copy-exercise": {
      fields: ["caseId"],
      run: (pool, input, at) => recordCopyExerciseFollowup(pool, { ...input, verifiedAt: at }),
    },
    "register-case": {
      fields: ["caseId", "orderId", "receivedAt", "respondBy", "right", "verifiedOwner"],
      run: (pool, input) =>
        recordPrivacyRequest(pool, {
          ...input,
          receivedAt: new Date(input.receivedAt),
          respondBy: new Date(input.respondBy),
        }),
    },
    "record-decision": {
      fields: ["caseId", "communicatedAt", "communicationRef", "decidedAt", "decision", "reason"],
      run: (pool, input) =>
        recordPrivacyDetermination(pool, {
          ...input,
          decidedAt: new Date(input.decidedAt),
          communicatedAt: new Date(input.communicatedAt),
        }),
    },
  }),
);

async function readInput({ fields, optional = [] }) {
  if (fields.length === 0) return {};
  const chunks = [];
  let bytes = 0;
  for await (const part of process.stdin) {
    bytes += part.length;
    if (bytes > 4096) throw new Error("Input exceeds the entry limit");
    chunks.push(part);
  }
  const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const allowed = new Set([...fields, ...optional]);
  if (
    !input ||
    Array.isArray(input) ||
    typeof input !== "object" ||
    !fields.every((name) => Object.hasOwn(input, name)) ||
    Object.keys(input).some((name) => !allowed.has(name)) ||
    (fields.includes("orderId") && !toOrderId(input.orderId))
  )
    throw new Error("Invalid administrative input");
  return input;
}

async function run() {
  const [name, ...rest] = process.argv.slice(2);
  const action = actions.get(name);
  if (rest.length !== 0 || !action) throw new Error("Unknown administrative action");
  const input = await readInput(action);
  const profile = databaseProfile(process.env["PAGAQR_MIGRATOR_DATABASE_URL"] ?? "", process.env);
  if (!profile) throw new Error("Check the administrative database URL");
  const pool = new pg.Pool({
    connectionString: profile.url,
    max: 1,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
  });
  pool.on("error", () => console.error("Administrative database connection interrupted"));
  try {
    const result = await action.run(pool, input, new Date());
    if (result === false || result === undefined) process.exitCode = 2;
    if (result !== undefined) {
      const output =
        typeof result === "boolean"
          ? { applied: result }
          : typeof result === "number"
            ? { purged: result }
            : result;
      console.info(JSON.stringify(output));
    }
  } finally {
    await pool.end();
  }
}

run().catch(() => {
  console.error("Administrative operation failed. Check the input, schema and authorized role.");
  process.exitCode = 1;
});
