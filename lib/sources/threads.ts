import { dbConfig, rest } from "../db";
import { sum, type Post, type Totals } from "./meta";
import { failed, needsSetup, scrub, type Source } from "./types";

/**
 * Threads (10 Dec 2026): posts, views, likes and replies from graph.threads.net with a long-lived Threads user token
 * (THREADS_TOKEN: threads_basic, threads_manage_insights, threads_read_replies, threads_manage_replies).
 *
 * Threads tokens last 60 days. Once the token is more than 20 days old the Desk swaps it for a fresh one
 * (refresh_access_token) and keeps the current token and when it was issued in Supabase (desk_secrets, see
 * supabase/social.sql). THREADS_TOKEN in Vercel is the fallback, and a different token pasted there wins over the
 * stored one. Tokens are never logged or sent to the page, and Threads paging links (which carry the token) are never
 * followed or passed on: paging uses the `after` cursor only.
 */
export const THREADS = "https://graph.threads.net/v1.0";
const REFRESH_AFTER = 20 * 86_400_000;
const RETRY_AFTER = 86_400_000;

export type ThreadsData = { posts: Post[]; totals: Totals; username?: string; tokenNote?: string };
export type ThreadsToken = { token: string; stored: boolean; note?: string };

let memo: { t: ThreadsToken; at: number } | null = null;

async function hash(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function save(value: string, issuedAt: number, envHash: string): Promise<void> {
  await rest("desk_secrets?on_conflict=key", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: JSON.stringify({ key: "threads_token", value, issued_at: new Date(issuedAt).toISOString(), env_hash: envHash, updated_at: new Date().toISOString() }),
  });
}

/** The current Threads token: the stored (self-renewed) one, else THREADS_TOKEN. Renews it when it's > 20 days old. */
export async function threadsToken(): Promise<ThreadsToken | null> {
  if (memo && Date.now() - memo.at < 10 * 60_000) return memo.t;
  const env = (process.env.THREADS_TOKEN || "").trim();
  if (!dbConfig()) {
    if (!env) return null;
    const t = { token: env, stored: false, note: "Supabase isn't connected, so the Threads token can't renew itself: paste a fresh THREADS_TOKEN every 60 days." };
    memo = { t, at: Date.now() };
    return t;
  }
  const envHash = env ? await hash(env) : "";
  let row: { value: string; issued_at: string; env_hash: string } | undefined;
  let storeOk = true;
  try {
    row = (await (await rest("desk_secrets?key=eq.threads_token&select=value,issued_at,env_hash")).json())[0];
  } catch {
    storeOk = false;
  }
  let token: string;
  let issued: number;
  if (row?.value && (!env || row.env_hash === envHash)) {
    token = row.value;
    issued = Date.parse(row.issued_at) || 0;
  } else if (env) {
    token = env;
    issued = 0; // unknown: renew now (or learn that it's too new to renew)
  } else return null;

  let note: string | undefined;
  if (!storeOk) {
    note = "The Threads token can't renew itself yet: run supabase/social.sql in Supabase (SQL editor).";
  } else if (Date.now() - issued > REFRESH_AFTER) {
    try {
      const res = await fetch(`https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(token)}`, { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (res.ok && typeof j.access_token === "string" && j.access_token) {
        token = j.access_token;
        issued = Date.now();
        await save(token, issued, envHash);
      } else {
        // Too new to renew (Meta needs it to be a day old), or refused: keep using it and try again in a day.
        await save(token, Date.now() - REFRESH_AFTER + RETRY_AFTER, envHash);
        if (issued) note = `Threads didn't renew the token: ${scrub(j?.error?.message || `HTTP ${res.status}`, 160)}`;
      }
    } catch (e) {
      note = `Threads token renewal failed: ${scrub(e, 160)}`;
    }
  }
  const t = { token, stored: storeOk, note };
  memo = { t, at: Date.now() };
  return t;
}

/** GET on graph.threads.net. Errors come back scrubbed of the token. */
export async function tget(path: string, token: string, revalidate: number | false = 600): Promise<any> {
  const sep = path.includes("?") ? "&" : "?";
  const init: RequestInit & { next?: { revalidate: number } } = revalidate === false ? { cache: "no-store" } : { next: { revalidate } };
  let res: Response;
  try {
    res = await fetch(`${THREADS}${path}${sep}access_token=${encodeURIComponent(token)}`, init);
  } catch (e) {
    throw new Error(scrub(e));
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(scrub(json?.error?.message || `HTTP ${res.status}`));
  return json;
}

/** Follow Threads paging with the `after` cursor (never the `next` link, which carries the token). */
export async function tall(path: string, token: string, max = 100): Promise<any[]> {
  const out: any[] = [];
  let after = "";
  while (out.length < max) {
    const r = await tget(`${path}${after ? `&after=${encodeURIComponent(after)}` : ""}`, token);
    out.push(...(r.data || []));
    after = r.paging?.cursors?.after || "";
    if (!after || !r.paging?.next || !(r.data || []).length) break;
  }
  return out.slice(0, max);
}

/** Threads posts (reposts of other people's posts left out) with views, likes and replies per post. */
export async function getThreads(): Promise<Source<ThreadsData>> {
  let tok: ThreadsToken | null;
  try {
    tok = await threadsToken();
  } catch (e) {
    return failed(e, "Threads token");
  }
  if (!tok) return needsSetup("Add THREADS_TOKEN (the long-lived Threads token) in Vercel > north > Settings > Environment Variables, then redeploy.");
  const token = tok.token;
  try {
    const me = await tget("/me?fields=id,username", token).catch(() => null);
    const list = (await tall("/me/threads?fields=id,text,timestamp,permalink,media_type,thumbnail_url,media_url&limit=50", token)).filter(
      (t: any) => t.media_type !== "REPOST_FACADE",
    );
    const posts: Post[] = await Promise.all(
      list.map(async (t: any) => {
        const metrics: Record<string, number> = {};
        try {
          const r = await tget(`/${t.id}/insights?metric=views,likes,replies,reposts,quotes,shares`, token);
          for (const m of r.data || []) {
            const v = Number(m.values?.[0]?.value ?? m.total_value?.value ?? 0);
            metrics[m.name === "replies" ? "comments" : m.name] = v;
          }
        } catch {
          // A post Threads won't give insights for still shows, with — for its numbers.
        }
        return {
          platform: "threads" as const,
          id: t.id,
          at: t.timestamp,
          caption: String(t.text || "").slice(0, 160),
          permalink: t.permalink,
          thumb: t.thumbnail_url || (t.media_type === "IMAGE" ? t.media_url : undefined),
          metrics,
        };
      }),
    );
    posts.sort((a, b) => (a.at < b.at ? 1 : -1));
    return { status: "live", data: { posts, totals: sum(posts, "threads"), username: me?.username, tokenNote: tok.note }, updatedAt: Date.now() };
  } catch (e) {
    return failed(e, "Threads API");
  }
}
