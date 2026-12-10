import { forgetComments, platformName, REPLY_MAX, sendReply, type CommentPlatform } from "@/lib/comments";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { scrub } from "@/lib/sources/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const PLATFORMS: CommentPlatform[] = ["instagram", "facebook", "threads"];

function cookie(req: Request, name: string): string | undefined {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : undefined;
}

/**
 * POST {platform, id, text}: post one public reply under a comment. Only ever called by the Desk after the owner
 * presses send and confirms. Same-origin only, and the Desk login is checked here as well as in the proxy.
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return Response.json({ ok: false, error: "wrong origin" }, { status: 403 });
  if (!(await verifySession(cookie(req, SESSION_COOKIE)))) return Response.json({ ok: false, error: "sign in again" }, { status: 401 });
  let body: { platform?: string; id?: string; text?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "bad request" }, { status: 400 });
  }
  const platform = String(body.platform || "") as CommentPlatform;
  const id = String(body.id || "");
  const text = String(body.text || "").trim();
  if (!PLATFORMS.includes(platform)) return Response.json({ ok: false, error: "unknown platform" }, { status: 400 });
  if (!/^[0-9_]{5,64}$/.test(id)) return Response.json({ ok: false, error: "bad comment id" }, { status: 400 });
  if (text.length < 2) return Response.json({ ok: false, error: "write a reply first" }, { status: 400 });
  if (text.length > REPLY_MAX[platform]) {
    return Response.json({ ok: false, error: `reply too long (${REPLY_MAX[platform]} characters max on ${platformName(platform)})` }, { status: 400 });
  }
  try {
    const replyId = await sendReply(platform, id, text);
    forgetComments();
    return Response.json({ ok: true, id: replyId });
  } catch (e) {
    return Response.json({ ok: false, error: `${platformName(platform)} refused the reply: ${scrub(e, 200)}` }, { status: 502 });
  }
}
