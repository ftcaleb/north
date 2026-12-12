import { rest } from "@/lib/db";
import { deskCaller } from "@/lib/prospects/auth";
import { parseLine } from "@/lib/prospects/clean";
import { dmFor, emailFor, whatsappLink } from "@/lib/prospects/draft";
import { linksFor } from "@/lib/prospects/links";
import { draftInput, sendFirstEmail, sentToday } from "@/lib/prospects/sender";
import { getSetting, setSetting } from "@/lib/prospects/settings";
import { addProspects, checkNext, isStatus, listProspects, prospectCounts, setStatus, type ProspectView } from "@/lib/prospects/store";
import type { ProspectRow } from "@/lib/prospects/types";
import { scrub } from "@/lib/sources/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const VIEWS: ProspectView[] = ["shortlist", "all", "nosite", "dms", "contacted"];

async function one(id: number): Promise<ProspectRow | null> {
  return (await (await rest(`prospects?id=eq.${id}&select=*`)).json())[0] || null;
}

/** Pages viewed through each contacted prospect's tracked link (utm_campaign p-<key>), last 60 days. */
async function clicksFor(rows: ProspectRow[]): Promise<void> {
  const ids = rows.filter((r) => ["sent", "replied", "meeting", "won", "later"].includes(r.status)).map((r) => r.id);
  if (!ids.length) return;
  const msgs: { prospect_id: number; track_key: string }[] = await (await rest(`prospect_messages?prospect_id=in.(${ids.join(",")})&track_key=not.is.null&select=prospect_id,track_key`)).json();
  if (!msgs.length) return;
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const ev: { campaign: string }[] = await (await rest(`events?campaign=like.p-*&type=eq.pv&at=gte.${encodeURIComponent(since)}&select=campaign&limit=5000`)).json();
  const per = new Map<string, number>();
  for (const e of ev) per.set(e.campaign, (per.get(e.campaign) || 0) + 1);
  const byProspect = new Map<number, number>();
  for (const m of msgs) byProspect.set(m.prospect_id, (byProspect.get(m.prospect_id) || 0) + (per.get(`p-${m.track_key}`) || 0));
  for (const r of rows) if (byProspect.has(r.id)) r.clicks = byProspect.get(r.id);
}

/** GET ?view=shortlist|all|nosite|dms|contacted: the card's list, the hot leads to call, counts and the sending switch. */
export async function GET(req: Request) {
  const denied = await deskCaller(req, false);
  if (denied) return Response.json({ ok: false, error: denied }, { status: 401 });
  const v = new URL(req.url).searchParams.get("view") as ProspectView;
  const view = VIEWS.includes(v) ? v : "shortlist";
  try {
    const [counts, rows, hot, sending, commentDm, today] = await Promise.all([
      prospectCounts(),
      listProspects(view),
      listProspects("hot", 20),
      getSetting("sending"),
      getSetting("comment_dm"),
      sentToday(),
    ]);
    await clicksFor(rows);
    return Response.json({ ok: true, counts, rows, hot, sending, commentDm, sentToday: today, booking: !!process.env.BOOKING_URL }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const msg = scrub(e);
    return Response.json({ ok: false, error: /relation|does not exist|42P01|column/.test(msg) ? "Run supabase/prospects.sql in Supabase first." : msg });
  }
}

/**
 * POST from the Desk only:
 *  {action:"add", text, sector?, city?}        one website, @username or "Name, phone" per line
 *  {action:"status", id, status}               e.g. not_fit, later, shortlisted
 *  {action:"check"}                            check the next 3 waiting businesses now
 *  {action:"preview", id}                      the email and DM this business would get
 *  {action:"test", id}                         send this business's email to Caleb's own inbox
 *  {action:"dm_sent", id, channel}             Caleb sent the Instagram / WhatsApp DM by hand
 *  {action:"call", id, outcome}                interested | no_answer | not_fit
 *  {action:"settings", sending?, commentDm?}   the sending switch, cap and pause; comment-to-DM on/off
 */
export async function POST(req: Request) {
  const denied = await deskCaller(req, true);
  if (denied) return Response.json({ ok: false, error: denied }, { status: denied === "wrong origin" ? 403 : 401 });
  let b: any;
  try {
    b = await req.json();
  } catch {
    return Response.json({ ok: false, error: "bad request" }, { status: 400 });
  }
  const id = Number(b.id);
  try {
    if (b.action === "add") {
      const lines = String(b.text || "").split(/\r?\n/).slice(0, 200);
      const items = lines.map(parseLine).filter(Boolean).map((x) => ({ ...x!, sector: String(b.sector || ""), city: String(b.city || ""), source: "manual", signal: { kind: "manual" as const } }));
      return Response.json({ ok: true, ...(await addProspects(items)) });
    }
    if (b.action === "check") return Response.json({ ok: true, ...(await checkNext(3)) });
    if (b.action === "settings") {
      if (b.sending) {
        const cur = await getSetting("sending");
        const mode = ["off", "test", "on"].includes(b.sending.mode) ? b.sending.mode : cur.mode;
        const cap = Math.min(Math.max(Number(b.sending.cap ?? cur.cap) || 5, 1), 40);
        await setSetting("sending", { ...cur, mode, cap });
      }
      if (b.commentDm) {
        const cur = await getSetting("comment_dm");
        await setSetting("comment_dm", { ...cur, auto: !!b.commentDm.auto });
      }
      return Response.json({ ok: true });
    }
    if (!Number.isInteger(id)) return Response.json({ ok: false, error: "bad request" }, { status: 400 });
    if (b.action === "status") {
      if (!isStatus(String(b.status))) return Response.json({ ok: false, error: "bad request" }, { status: 400 });
      await setStatus(id, b.status);
      return Response.json({ ok: true });
    }
    const p = await one(id);
    if (!p) return Response.json({ ok: false, error: "not found" }, { status: 404 });
    if (b.action === "preview") {
      const links = await linksFor(0, "preview", p.domain || p.name);
      const e = emailFor(draftInput(p), { ...links, optout: "(the stop link goes here)" });
      const dm = dmFor(draftInput(p));
      return Response.json({ ok: true, email: { subject: e.subject, text: e.text }, dm, whatsapp: p.whatsapp ? whatsappLink(dm, p.whatsapp) : null });
    }
    if (b.action === "test") return Response.json(await sendFirstEmail(p, true));
    if (b.action === "dm_sent") {
      const channel = b.channel === "whatsapp" ? "whatsapp" : "instagram";
      await rest("prospect_messages", { method: "POST", prefer: "return=minimal", body: JSON.stringify({ prospect_id: id, channel, body: dmFor(draftInput(p)), status: "sent", sent_at: new Date().toISOString() }) });
      await setStatus(id, "sent");
      return Response.json({ ok: true });
    }
    if (b.action === "call") {
      const now = new Date().toISOString();
      if (b.outcome === "interested") await rest(`prospects?id=eq.${id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ status: "meeting", updated_at: now }) });
      else if (b.outcome === "not_fit") await rest(`prospects?id=eq.${id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ status: "not_fit", heat: "", updated_at: now }) });
      else {
        const tries = (p.call_attempts || 0) + 1;
        // No answer: the card comes back the next day, at most twice; after that it's parked as "later".
        const patch = tries >= 3 ? { call_attempts: tries, status: "later", heat: "later" } : { call_attempts: tries };
        await rest(`prospects?id=eq.${id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ ...patch, updated_at: now }) });
      }
      return Response.json({ ok: true });
    }
    return Response.json({ ok: false, error: "unknown action" }, { status: 400 });
  } catch (e) {
    return Response.json({ ok: false, error: scrub(e) });
  }
}
