import { rest, sastDay } from "../db";
import { callScript } from "../inbox";
import { emailFor, reportFor, type DraftInput } from "./draft";
import { linksFor, newKey } from "./links";
import { getSetting } from "./settings";
import type { ProspectRow } from "./types";

/**
 * Sending first emails. Rules enforced here, not left to memory:
 *  - only when sending is switched on in the Desk (test mode sends at most 5 a day), never in the holiday pause
 *  - weekdays 08:00-16:00 Johannesburg time only
 *  - one cold email per business, ever; anyone on the do-not-contact list is skipped
 *  - the daily cap counts every email sent today
 * Mail goes out from info@ through the lead sheet's Apps Script ("psend", docs/leads/Prospects.gs).
 */
export function draftInput(p: ProspectRow): DraftInput {
  return { name: p.name.replace(/^@/, ""), domain: p.domain, sector: p.sector, city: p.city, source: p.source, instagram: p.instagram, audit: p.audit, reasons: p.reasons || [] };
}

export async function isSuppressed(values: string[]): Promise<boolean> {
  const v = values.filter(Boolean).map((x) => x.toLowerCase().replace(/"/g, ""));
  if (!v.length) return false;
  const rows = await (await rest(`suppression?value=in.(${encodeURIComponent(v.map((x) => `"${x}"`).join(","))})&select=value&limit=1`)).json();
  return rows.length > 0;
}

export async function suppress(values: { value: string; kind: "email" | "domain" | "phone" | "instagram" }[], reason: string): Promise<void> {
  const rows = values.filter((v) => v.value).map((v) => ({ value: v.value.toLowerCase(), kind: v.kind, reason }));
  if (!rows.length) return;
  await rest("suppression?on_conflict=value", { method: "POST", prefer: "resolution=ignore-duplicates,return=minimal", body: JSON.stringify(rows) });
}

function sastHour(now = Date.now()): { hour: number; weekday: number } {
  const d = new Date(now + 2 * 3600_000);
  return { hour: d.getUTCHours(), weekday: d.getUTCDay() };
}

export async function sentToday(): Promise<number> {
  const start = new Date(`${sastDay()}T00:00:00+02:00`).toISOString();
  const res = await rest(`prospect_messages?select=id&channel=eq.email&status=eq.sent&sent_at=gte.${encodeURIComponent(start)}&limit=1`, { prefer: "count=exact" });
  return Number(res.headers.get("content-range")?.split("/")[1] || 0);
}

async function alreadyContacted(p: ProspectRow): Promise<boolean> {
  const mine = await (await rest(`prospect_messages?prospect_id=eq.${p.id}&status=eq.sent&select=id&limit=1`)).json();
  if (mine.length) return true;
  if (!p.email) return false;
  const same = await (await rest(`prospects?email=eq.${encodeURIComponent(p.email)}&id=neq.${p.id}&status=in.(sent,replied,meeting,won,do_not_contact)&select=id&limit=1`)).json();
  return same.length > 0;
}

/** Sends one first email (or a test copy to Caleb's own inbox when `test` is set). */
export async function sendFirstEmail(p: ProspectRow, test = false): Promise<{ ok: boolean; error?: string }> {
  if (!p.email && !test) return { ok: false, error: "no email address" };
  if (!test && ((await isSuppressed([p.email, p.domain || ""])) || (await alreadyContacted(p)))) return { ok: false, error: "already contacted or opted out" };
  const key = newKey();
  const [msg] = await (
    await rest("prospect_messages", { method: "POST", prefer: "return=representation", body: JSON.stringify({ prospect_id: p.id, channel: "email", status: test ? "skipped" : "queued", track_key: key }) })
  ).json();
  const links = await linksFor(msg.id, key, p.domain || p.name);
  const e = emailFor(draftInput(p), links);
  const subject = test ? `[test] ${e.subject}` : e.subject;
  await rest(`prospect_messages?id=eq.${msg.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ subject, body: e.text }) });
  try {
    const r = await callScript<{ ok: boolean; threadId?: string; error?: string }>("psend", { to: test ? "__me__" : p.email, subject, text: e.text, html: e.html, label: test ? "" : "prospects" });
    if (!r?.ok) throw new Error(r?.error || "Apps Script didn't send it");
    if (!test) {
      await rest(`prospect_messages?id=eq.${msg.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ status: "sent", sent_at: new Date().toISOString(), thread_id: r.threadId || "" }) });
      await rest(`prospects?id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ status: "sent", updated_at: new Date().toISOString() }) });
    }
    return { ok: true };
  } catch (err) {
    await rest(`prospect_messages?id=eq.${msg.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ status: test ? "skipped" : "failed" }) }).catch(() => undefined);
    return { ok: false, error: String(err).slice(0, 200) };
  }
}

export type SendRun = { sent: number; skipped: number; failed: number; why?: string };

/** Sends today's first emails, best-scored first, up to the cap. Called once a weekday morning. */
export async function sendDue(now = Date.now()): Promise<SendRun> {
  const s = await getSetting("sending");
  if (s.mode === "off") return { sent: 0, skipped: 0, failed: 0, why: "sending is off" };
  const today = sastDay(now);
  if (s.pauseFrom && s.pauseUntil && today >= s.pauseFrom && today <= s.pauseUntil) return { sent: 0, skipped: 0, failed: 0, why: `paused until ${s.pauseUntil}` };
  const { hour, weekday } = sastHour(now);
  if (weekday === 0 || weekday === 6 || hour < 8 || hour >= 16) return { sent: 0, skipped: 0, failed: 0, why: "outside weekday working hours" };
  const cap = s.mode === "test" ? Math.min(s.cap, 5) : Math.min(Math.max(s.cap, 1), 40);
  let left = cap - (await sentToday());
  const run: SendRun = { sent: 0, skipped: 0, failed: 0 };
  if (left <= 0) return { ...run, why: "today's cap is reached" };
  const list: ProspectRow[] = await (await rest(`prospects?status=eq.shortlisted&email=neq.&order=score.desc,checked_at.asc&limit=${left * 3}&select=*`)).json();
  for (const p of list) {
    if (left <= 0) break;
    const r = await sendFirstEmail(p);
    if (r.ok) {
      run.sent++;
      left--;
    } else if (/already contacted|opted out/.test(r.error || "")) run.skipped++;
    else run.failed++;
  }
  return run;
}

/** After someone asks for it: the one-page report, as a reply in the same email thread. */
export async function sendReport(p: ProspectRow, threadId: string): Promise<boolean> {
  const key = newKey();
  const [msg] = await (await rest("prospect_messages", { method: "POST", prefer: "return=representation", body: JSON.stringify({ prospect_id: p.id, channel: "email", status: "queued", track_key: key, thread_id: threadId }) })).json();
  const r = reportFor(draftInput(p), await linksFor(msg.id, key, p.domain || p.name));
  const out = await callScript<{ ok: boolean }>("psend", { to: p.email, subject: r.subject, text: r.text, threadId }).catch(() => ({ ok: false }));
  await rest(`prospect_messages?id=eq.${msg.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ subject: r.subject, body: r.text, status: out.ok ? "sent" : "failed", sent_at: new Date().toISOString() }) });
  return out.ok;
}

/** An email to Caleb's own inbox (the Apps Script account), so his phone's Gmail app shows it straight away. */
export async function alertOwner(subject: string, text: string): Promise<void> {
  await callScript("psend", { to: "__me__", subject, text }).catch(() => undefined);
}
