import { SESSION_COOKIE, verifySession } from "../auth";

/** Same-origin Desk calls: the login cookie must be valid and, for writes, the Origin must be the Desk itself. */
export async function deskCaller(req: Request, write: boolean): Promise<string | null> {
  const origin = req.headers.get("origin");
  if (write && origin && origin !== new URL(req.url).origin) return "wrong origin";
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  return (await verifySession(m ? decodeURIComponent(m[1]) : undefined)) ? null : "sign in again";
}

function same(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Machine callers (the nightly finder, Vercel's cron) send "Authorization: Bearer <secret>". */
export function bearerIs(req: Request, ...envNames: string[]): boolean {
  const got = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  return envNames.some((n) => same(got, (process.env[n] || "").trim()));
}
