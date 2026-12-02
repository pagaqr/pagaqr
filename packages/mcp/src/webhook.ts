const AUTHORITY = /^[A-Za-z0-9.-]+(?::443)?$/;
const HOSTNAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/;
const LOCAL_SUFFIX = /(?:^|\.)(?:localhost|local|internal|home\.arpa)$/;
const ROUTE = /^\/(?:[A-Za-z0-9_~.-]+\/)*[A-Za-z0-9_~.-]+\/?$/;

export function canonicalWebhookUrl(value: string): string | undefined {
  if (value.includes("?") || value.includes("#")) return undefined;
  if (value.length > 2048 || !value.startsWith("https://") || /[\s\\]/u.test(value)) return undefined;
  const separator = value.indexOf("/", "https://".length);
  if (separator < 0) return undefined;
  const authority = value.slice("https://".length, separator);
  // URL normalizes empty hosts, user info and ports. Check the operator's authority first.
  if (!AUTHORITY.test(authority)) return undefined;
  const route = value.slice(separator).split(/[?#]/, 1)[0] ?? "";
  if (!ROUTE.test(route) || route.split("/").some((segment) => segment === "." || segment === "..")) {
    return undefined;
  }
  try {
    const url = new URL(value);
    if (!HOSTNAME.test(url.hostname) || LOCAL_SUFFIX.test(url.hostname)) return undefined;
    return url.origin + url.pathname;
  } catch {
    return undefined;
  }
}
