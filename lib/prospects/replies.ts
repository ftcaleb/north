import { rest } from "../db";
import { replyIntent } from "./intent";
import { DESK_URL } from "./links";
import { alertOwner, sendReport, suppress } from "./sender";
import type { ProspectRow } from "./types";

/**
 * A reply from a prospect (Gmail, via the Apps Script's 10-minute check, or Instagram, via Meta's webhook).
 * Sorted by intent: a no goes on the do-not-contact list for good; "later" is parked; anything else is a hot lead,
 * which emails Caleb straight away and puts a call card at the top of the Desk. Asking for the report sends it.
 */
export async function handleReply(p: ProspectRow, from: string, text: string, opts: { threadId?: string; channel: "email" | "instagram" | "whatsapp" }): Promise<string> {
  const intent = replyIntent(text);
  const said = text.replace(/\s+/g, " ").trim().slice(0, 600);
  const now = new Date().toISOString();
  // A bounce ("address not found") from the mail system: that address is never tried again.
  if (/mailer-daemon|postmaster|mail delivery/i.test(from) || /address not found|couldn't be delivered|undeliverable|does not exist/i.test(said)) {
    await suppress([{ value: p.email, kind: "email" }], "bounced");
    await rest(`prospects?id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ status: "checked", notes: `${p.notes ? `${p.notes} ` : ""}Email bounced: ${p.email}.`.slice(0, 1000), email: "", updated_at: now }) });
    return "bounced";
  }
  if (intent === "away") return "away";
  if (intent === "stop") {
    await suppress(
      [
        { value: from.includes("@") ? from : "", kind: "email" },
        { value: p.email, kind: "email" },
        { value: p.domain || "", kind: "domain" },
        { value: p.instagram, kind: "instagram" },
      ],
      "asked not to be contacted",
    );
    await rest(`prospects?id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ status: "do_not_contact", heat: "out", last_reply: said, replied_at: now, updated_at: now }) });
    return "stop";
  }
  if (intent === "later") {
    await rest(`prospects?id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ status: "later", heat: "later", last_reply: said, replied_at: now, updated_at: now }) });
    return "later";
  }
  await rest(`prospects?id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ status: "replied", heat: "hot", last_reply: said, replied_at: now, updated_at: now }) });
  let sent = false;
  if (intent === "report" && opts.channel === "email" && opts.threadId && p.email) sent = await sendReport(p, opts.threadId);
  const top = (p.reasons || []).filter((r) => !/^(Target sector|In Gauteng|No email, phone)/.test(r)).slice(0, 3);
  await alertOwner(
    `Hot lead: ${p.name} replied`,
    [
      `${p.name} replied on ${opts.channel}${sent ? " and asked for the report (sent automatically)" : ""}:`,
      "",
      `"${said}"`,
      "",
      p.phone ? `Call: ${p.phone}` : p.whatsapp ? `WhatsApp: ${p.whatsapp}` : "No phone number found: reply in the thread.",
      p.domain ? `Site: ${p.website}` : "No website.",
      ...(top.length ? ["", "What the check found:", ...top.map((r) => `- ${r}`)] : []),
      "",
      `Call card on the Desk: ${DESK_URL}/#prospects`,
    ].join("\n"),
  );
  return intent;
}

export async function prospectForThread(threadId: string): Promise<ProspectRow | null> {
  const m = (await (await rest(`prospect_messages?thread_id=eq.${encodeURIComponent(threadId)}&select=prospect_id&limit=1`)).json())[0];
  if (!m) return null;
  return (await (await rest(`prospects?id=eq.${m.prospect_id}&select=*`)).json())[0] || null;
}

export async function prospectForEmail(email: string): Promise<ProspectRow | null> {
  return (await (await rest(`prospects?email=eq.${encodeURIComponent(email.toLowerCase())}&status=in.(sent,replied,later)&select=*&limit=1`)).json())[0] || null;
}

export async function prospectForInstagram(username: string): Promise<ProspectRow | null> {
  return (await (await rest(`prospects?instagram=eq.${encodeURIComponent(username.toLowerCase())}&select=*&limit=1`)).json())[0] || null;
}
