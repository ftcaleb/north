import { tiktokApp, tiktokAuthUrl } from "@/lib/sources/tiktok";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Starts the one-time TikTok sign-in (the Desk login is checked by the proxy). A random state guards the callback. */
export async function GET(req: Request) {
  if (!tiktokApp()) return new Response("Add TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET in Vercel first, then redeploy.", { status: 503 });
  const origin = new URL(req.url).origin;
  const state = crypto.randomUUID();
  const res = Response.redirect(tiktokAuthUrl(`${origin}/api/tiktok/callback`, state), 302);
  const out = new Response(null, { status: 302, headers: res.headers });
  out.headers.append("set-cookie", `tiktok_state=${state}; Path=/api/tiktok; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
  return out;
}
