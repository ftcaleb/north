import { bearerIs } from "@/lib/prospects/auth";
import { handleReply, prospectForEmail, prospectForThread } from "@/lib/prospects/replies";
import { scrub } from "@/lib/sources/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The lead sheet's Apps Script posts each new reply in a "prospects" thread here every 10 minutes
 * (Authorization: Bearer PROSPECTS_IMPORT_SECRET): {threadId, from, text}.
 */
export async function POST(req: Request) {
  if (!bearerIs(req, "PROSPECTS_IMPORT_SECRET")) return Response.json({ ok: false, error: "not allowed" }, { status: 401 });
  let b: any;
  try {
    b = await req.json();
  } catch {
    return Response.json({ ok: false, error: "bad request" }, { status: 400 });
  }
  try {
    const threadId = String(b.threadId || "");
    const from = String(b.from || "").toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/)?.[0] || "";
    const p = (threadId && (await prospectForThread(threadId))) || (from && (await prospectForEmail(from))) || null;
    if (!p) return Response.json({ ok: true, matched: false });
    const result = await handleReply(p, from, String(b.text || ""), { threadId, channel: "email" });
    return Response.json({ ok: true, matched: true, result });
  } catch (e) {
    return Response.json({ ok: false, error: scrub(e) });
  }
}
