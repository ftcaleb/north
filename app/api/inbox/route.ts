import { callScript, type InboxThread, type ThreadDetail } from "@/lib/inbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SETUP =
  'The inbox needs the new Inbox.gs in the lead sheet\'s Apps Script (the-studio docs/leads/Inbox.gs + 3 lines in doPost), then Deploy > Manage deployments > edit > New version.';

/** GET: newest inbox threads, or one thread with ?id= */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  try {
    if (id) {
      const r = await callScript<{ thread: ThreadDetail | null }>("thread", { id });
      if (!r.thread) return Response.json({ ok: false, error: "thread not found" }, { status: 404 });
      return Response.json({ ok: true, thread: r.thread }, { headers: { "cache-control": "no-store" } });
    }
    const r = await callScript<{ threads: InboxThread[] }>("inbox", { limit: 25 });
    if (!Array.isArray(r.threads)) return Response.json({ ok: false, setup: SETUP });
    return Response.json({ ok: true, threads: r.threads }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const msg = String((e as Error).message || e);
    return Response.json({ ok: false, error: msg, setup: /refused|unknown action|didn't answer/.test(msg) ? SETUP : undefined });
  }
}

/** POST {id, text}: reply in the thread (to the last person who wrote, not to ourselves). Same-origin only. */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return Response.json({ ok: false, error: "wrong origin" }, { status: 403 });
  let body: { id?: string; text?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "bad request" }, { status: 400 });
  }
  const id = String(body.id || "");
  const text = String(body.text || "").trim();
  if (!id || text.length < 2) return Response.json({ ok: false, error: "write a reply first" }, { status: 400 });
  if (text.length > 5000) return Response.json({ ok: false, error: "reply too long (5000 characters max)" }, { status: 400 });
  try {
    const r = await callScript<{ to: string; from: string }>("reply", { id, text });
    return Response.json({ ok: true, to: r.to, from: r.from });
  } catch (e) {
    return Response.json({ ok: false, error: String((e as Error).message || e) }, { status: 502 });
  }
}
