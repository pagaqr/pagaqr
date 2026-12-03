import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Development only: a sample QR for the payment preview, so the waiting view can be designed
 * without pey. The image is a fixed pattern, not a payable code.
 */
export async function GET(): Promise<Response> {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  const png = await readFile(join(process.cwd(), "src/app/vista-de-pago/sample-qr.png"));
  return new Response(png, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
