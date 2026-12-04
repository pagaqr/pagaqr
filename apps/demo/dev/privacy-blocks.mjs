import pg from "pg";
import { databaseProfile } from "../src/store/database-profile.ts";
import { toOrderId } from "../src/store/order-id.ts";
import { blockBuyerAccess, purgeBlockedBuyerLinks } from "../src/store/privacy-blocks.ts";

async function readDecision() {
  const chunks = [];
  let bytes = 0;
  for await (const part of process.stdin) {
    bytes += part.length;
    if (bytes > 4096) throw new Error("Decision exceeds the entry limit");
    chunks.push(part);
  }
  const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!input || Object.keys(input).sort().join(",") !== "caseId,orderId,until,verifiedOwner") {
    throw new Error("Invalid decision fields");
  }
  const orderId = toOrderId(input.orderId);
  if (!orderId || typeof input.until !== "string") throw new Error("Invalid decision");
  return { orderId, verifiedOwner: input.verifiedOwner, caseId: input.caseId, until: new Date(input.until) };
}

async function run() {
  const [action, ...rest] = process.argv.slice(2);
  if (rest.length || (action !== "block" && action !== "purge")) {
    throw new Error("Choose block with decision on standard input or purge");
  }
  const now = new Date();
  const decision = action === "block" ? await readDecision() : undefined;
  const profile = databaseProfile(process.env["PAGAQR_MIGRATOR_DATABASE_URL"] ?? "", process.env);
  if (!profile) throw new Error("Check the administrative database URL");
  const pool = new pg.Pool({ connectionString: profile.url, max: 1, connectionTimeoutMillis: 5_000 });
  pool.on("error", () => {
    console.error("Administrative database connection interrupted");
  });
  try {
    if (decision) {
      const applied = await blockBuyerAccess(pool, { ...decision, at: now });
      console.info(JSON.stringify({ applied }));
      if (!applied) process.exitCode = 2;
    } else {
      const purged = await purgeBlockedBuyerLinks(pool, now);
      console.info(JSON.stringify({ purged }));
    }
  } finally {
    await pool.end();
  }
}

run().catch(() => {
  console.error("Privacy operation failed. Check the decision, schema and authorized administrative role.");
  process.exitCode = 1;
});
