// Netlify runs no `vercel.json` crons: this scheduled function calls the store's cron route every minute,
// with the same bearer secret Vercel Cron sends.
export default async function pagaqrCron(): Promise<Response> {
  const origin = process.env["PAGAQR_STORE_ORIGIN"];
  const secret = process.env["CRON_SECRET"];
  if (!origin || !secret) return new Response(null, { status: 500 });
  const response = await fetch(`${origin}/api/pagaqr/cron`, {
    headers: { authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(25_000),
  });
  await response.body?.cancel();
  return new Response(null, { status: response.ok ? 204 : 502 });
}

export const config = { schedule: "* * * * *" };
