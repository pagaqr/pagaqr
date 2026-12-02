import { Pool } from "pg";
import { closeCampaign, exportCapture, openCampaign } from "./campaign.js";
import { migrateCapture } from "./database.js";
import { writeNewFile } from "./publication.js";

async function operate(args: string[]): Promise<void> {
  const [action, id, first, second] = args;
  const connectionString = process.env["CAPTURE_ADMIN_DATABASE_URL"];
  if (!connectionString) throw new Error("Capture admin connection is not configured");
  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5000 });
  try {
    if (action === "migrate" && args.length === 1) {
      await migrateCapture(pool);
      return;
    }
    if (action === "open" && args.length === 4 && id && first?.endsWith("Z") && second?.endsWith("Z")) {
      await openCampaign(pool, id, new Date(first), new Date(second));
      return;
    }
    if (action === "export" && args.length === 4 && id && first && second) {
      const capture = await exportCapture(pool, id, first);
      if (!capture) throw new Error("Capture is unavailable");
      await writeNewFile(second, JSON.stringify(capture) + "\n");
      return;
    }
    if (action === "purge" && args.length === 3 && id && (first === "approved" || first === "expired")) {
      const result = await closeCampaign(pool, id, first);
      process.stdout.write(result + "\n");
      if (result !== "closed") process.exitCode = 1;
      return;
    }
    throw new Error("Invalid capture operation");
  } finally {
    await pool.end();
  }
}

void operate(process.argv.slice(2)).catch(() => {
  process.stderr.write("Capture operation failed. Check authorization, arguments and campaign state.\n");
  process.exitCode = 1;
});
