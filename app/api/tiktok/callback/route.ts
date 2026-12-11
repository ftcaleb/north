import { tiktokConnect } from "@/lib/sources/tiktok";
import { scrub } from "@/lib/sources/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cookie(req: Request, name: string): string | undefined {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : undefined;
}

/** TikTok sends the owner back here after the sign-in. Checks the state, stores the tokens, returns to the Desk. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const done = (msg: string, ok: boolean) => {
    const r = new Response(null, { status: 302, headers: { location: `${url.origin}/?tiktok=${ok ? "connected" : encodeURIComponent(msg)}` } });
    r.headers.append("set-cookie", "tiktok_state=; Path=/api/tiktok; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    return r;
  };
  const state = url.searchParams.get("state") || "";
  if (!state || state !== cookie(req, "tiktok_state")) return done("the sign-in link expired, try again", false);
  const err = url.searchParams.get("error");
  if (err) return done(scrub(url.searchParams.get("error_description") || err, 120), false);
  const code = url.searchParams.get("code");
  if (!code) return done("TikTok sent no code back", false);
  try {
    await tiktokConnect(code, `${url.origin}/api/tiktok/callback`);
    return done("", true);
  } catch (e) {
    return done(scrub(e, 120), false);
  }
}
