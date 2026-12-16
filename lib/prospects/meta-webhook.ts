import { GRAPH } from "../sources/meta";
import { scrub } from "../sources/types";
import { cleanWebsite } from "./clean";
import { alertOwner } from "./sender";
import { getSetting, setSetting } from "./settings";
import { addProspects } from "./store";
import { handleReply, prospectForInstagram } from "./replies";

/**
 * Meta's Instagram webhook (comments on our posts, and DMs to us), set up in the "north tech" Meta app.
 *  - A comment with the keyword (default SITE) on one of our posts: the commenter becomes a prospect, and, when the
 *    Desk's switch is on, gets ONE automatic private reply (Meta's private-replies feature, within 7 days).
 *  - A DM to us from someone we contacted: treated like an email reply (hot lead alert, or opt-out on "stop").
 */
const token = () => (process.env.META_PAGE_TOKEN || "").trim().replace(/^["']|["']$/g, "").replace(/\s+/g, "");
const IG = () => process.env.META_IG_USER_ID || "17841422625166764";
const OUR = () => (process.env.META_IG_USERNAME || "northtechafrica").toLowerCase();

export async function verifySignature(raw: string, header: string | null): Promise<boolean> {
  const secret = process.env.META_APP_SECRET || "";
  if (!secret || !header?.startsWith("sha256=")) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(raw)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const got = header.slice(7);
  if (got.length !== sig.length) return false;
  let d = 0;
  for (let i = 0; i < sig.length; i++) d |= sig.charCodeAt(i) ^ got.charCodeAt(i);
  return d === 0;
}

const PRIVATE_REPLY =
  "Thanks for asking! Send me your website (or your business name if you don't have one yet) and I'll run the check and send you what I find. Caleb, NorthTech";

async function privateReply(commentId: string): Promise<string | null> {
  const r = await fetch(`${GRAPH}/${IG()}/messages?access_token=${encodeURIComponent(token())}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ recipient: { comment_id: commentId }, message: { text: PRIVATE_REPLY } }),
    cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  return r.ok && !j.error ? null : scrub(j?.error?.message || `HTTP ${r.status}`, 140);
}

async function usernameOf(igsid: string): Promise<string> {
  const r = await fetch(`${GRAPH}/${igsid}?fields=username&access_token=${encodeURIComponent(token())}`, { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  return String(j?.username || "").toLowerCase();
}

/** Comments already handled (webhook or poll), so nobody gets the DM twice. Keeps the newest 1,000 ids. */
async function seen(id: string): Promise<boolean> {
  const s = await getSetting("comment_seen");
  return s.ids.includes(id);
}
async function markSeen(id: string): Promise<void> {
  const s = await getSetting("comment_seen");
  if (!s.ids.includes(id)) await setSetting("comment_seen", { ids: [id, ...s.ids].slice(0, 1000) });
}

/** A comment on one of our posts. With the keyword (default SITE): add the commenter, send ONE private reply when the
 *  switch is on, and email Caleb. Returns true when it was a keyword comment seen for the first time. */
export async function keywordComment(id: string, username: string, text: string): Promise<boolean> {
  const who = username.toLowerCase();
  const s = await getSetting("comment_dm");
  const kw = new RegExp(`\\b${s.keyword.replace(/[^A-Za-z0-9]/g, "")}\\b`, "i");
  if (!id || !who || who === OUR() || !kw.test(text)) return false;
  if (await seen(id)) return false;
  await markSeen(id);
  await addProspects([{ instagram: who, source: "comment", signal: { kind: "comment", detail: text.slice(0, 300) } }]);
  const err = s.auto ? await privateReply(id) : "the automatic reply is switched off";
  await alertOwner(
    `@${who} asked for a site check`,
    `@${who} commented "${text.slice(0, 200)}" on one of our posts.\n\n${err ? `No automatic DM was sent (${err}). Reply from Instagram or the Desk.` : "They got the automatic DM asking for their website."}`,
  );
  return true;
}

/** Checks the comments on our posts from the last 7 days (Meta allows a private reply up to 7 days after a comment).
 *  Called every 10 minutes by the lead sheet's Apps Script, so this works without Meta's webhook review. */
export async function pollComments(): Promise<{ posts: number; comments: number; handled: number }> {
  const out = { posts: 0, comments: 0, handled: 0 };
  const since = Date.now() - 7 * 86400_000;
  const media = await fetch(`${GRAPH}/${IG()}/media?fields=id,timestamp,comments_count&limit=15&access_token=${encodeURIComponent(token())}`, { cache: "no-store" }).then((r) => r.json());
  if (media?.error) throw new Error(scrub(media.error.message, 140));
  for (const m of media?.data || []) {
    if (Date.parse(m.timestamp) < since) continue;
    out.posts++;
    if (!m.comments_count) continue;
    const c = await fetch(`${GRAPH}/${m.id}/comments?fields=id,text,username,timestamp&limit=50&access_token=${encodeURIComponent(token())}`, { cache: "no-store" }).then((r) => r.json());
    for (const k of c?.data || []) {
      out.comments++;
      if (await keywordComment(String(k.id), String(k.username || ""), String(k.text || ""))) out.handled++;
    }
  }
  return out;
}

export async function handleMetaEvent(body: any): Promise<void> {
  if (body?.object !== "instagram") return;
  for (const entry of body.entry || []) {
    for (const ch of entry.changes || []) {
      if (ch.field !== "comments") continue;
      const v = ch.value || {};
      await keywordComment(String(v.id || ""), String(v.from?.username || ""), String(v.text || ""));
    }
    for (const m of entry.messaging || []) {
      if (!m.message || m.message.is_echo) continue;
      const text = String(m.message.text || "");
      const who = await usernameOf(String(m.sender?.id || ""));
      if (!who || who === OUR()) continue;
      let p = await prospectForInstagram(who);
      if (!p) {
        const site = text.match(/\b((https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+\.?[a-z]{2,}(\/\S*)?)/i)?.[1];
        await addProspects([{ instagram: who, website: cleanWebsite(site), source: "instagram dm", signal: { kind: "instagram", detail: text.slice(0, 300) } }]);
        p = await prospectForInstagram(who);
      }
      if (p) await handleReply(p, who, text, { channel: "instagram" });
    }
  }
}
