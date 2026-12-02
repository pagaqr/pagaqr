import { randomUUID } from "node:crypto";
import { link, open, unlink } from "node:fs/promises";

export async function writeNewFile(path: string, data: Buffer | string): Promise<void> {
  const pending = path + ".pending-" + randomUUID();
  const file = await open(pending, "wx", 0o600);
  try {
    await file.writeFile(data);
    await file.sync();
    await file.close();
    await link(pending, path);
  } finally {
    await file.close();
    await unlink(pending);
  }
}
