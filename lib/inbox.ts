/**
 * The Desk inbox (8 Dec 2026): read and reply to info@northtech.africa threads through the lead sheet's Apps Script
 * (the same web app and secret as the leads). The script runs as the inbox owner, so replies go out from that mailbox.
 * Needs Inbox.gs + three lines in doPost (the-studio docs/leads/Inbox.gs), deployed as a new version.
 */
export type InboxThread = { id: string; subject: string; from: string; date: string; unread: boolean; count: number; snippet: string };
export type InboxMessage = { from: string; to: string; date: string; text: string; mine: boolean; replyTo?: string };
export type ThreadDetail = { id: string; subject: string; messages: InboxMessage[] };

export async function callScript<T = any>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
  const url = process.env.LEADS_WEBHOOK_URL;
  const secret = process.env.LEADS_WEBHOOK_SECRET;
  if (!url || !secret) throw new Error("LEADS_WEBHOOK_URL / LEADS_WEBHOOK_SECRET are not set");
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ secret, action, ...extra }),
    redirect: "follow",
    cache: "no-store",
  });
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("the sheet's script didn't answer with data");
  }
  if (!json.ok) throw new Error(json.error || "the sheet's script refused");
  return json as T;
}
