import { GRAPH } from "./sources/meta";
import { tget, threadsToken, THREADS } from "./sources/threads";
import { scrub } from "./sources/types";

/**
 * Comments on our posts (10 Dec 2026): Instagram comments on the last 20 posts, Facebook comments on the last 20 Page
 * posts, and replies to the last 20 Threads posts, each marked answered or not (answered = we replied under it).
 * Replies are only ever posted by POST /api/comments/reply, after the owner presses send and confirms.
 */
export type CommentPlatform = "instagram" | "facebook" | "threads";
export type CommentReply = { who: string; text: string; at: string; mine: boolean };
export type SocialComment = {
  platform: CommentPlatform;
  id: string;
  post: string;
  permalink: string;
  who: string;
  text: string;
  at: string;
  answered: boolean;
  replies: CommentReply[];
};
export type CommentsData = { comments: SocialComment[]; notes: string[]; updatedAt: number };

const PLATFORM_NAME: Record<CommentPlatform, string> = { instagram: "Instagram", facebook: "Facebook", threads: "Threads" };
export const platformName = (p: CommentPlatform) => PLATFORM_NAME[p];

async function gget(path: string, token: string): Promise<any> {
  const sep = path.includes("?") ? "&" : "?";
  let res: Response;
  try {
    res = await fetch(`${GRAPH}${path}${sep}access_token=${encodeURIComponent(token)}`, { cache: "no-store" });
  } catch (e) {
    throw new Error(scrub(e));
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(scrub(json?.error?.message || `HTTP ${res.status}`));
  return json;
}

const firstLine = (s: unknown) => String(s || "").split("\n")[0].slice(0, 90);

async function instagram(token: string, ig: string): Promise<SocialComment[]> {
  const acct = await gget(`/${ig}?fields=username`, token).catch(() => null);
  const me = String(acct?.username || "").toLowerCase();
  const mine = (c: any) => c?.from?.id === ig || (!!me && String(c?.username || "").toLowerCase() === me);
  const media = (await gget(`/${ig}/media?fields=id,caption,permalink,comments_count&limit=20`, token)).data || [];
  const out: SocialComment[] = [];
  await Promise.all(
    media
      .filter((m: any) => Number(m.comments_count) > 0)
      .map(async (m: any) => {
        const r = await gget(`/${m.id}/comments?fields=id,text,username,timestamp,from,replies{id,text,username,timestamp,from}&limit=50`, token);
        for (const c of r.data || []) {
          if (mine(c)) continue;
          const replies: CommentReply[] = (c.replies?.data || []).map((x: any) => ({ who: x.username || "someone", text: x.text || "", at: x.timestamp, mine: mine(x) }));
          out.push({
            platform: "instagram",
            id: c.id,
            post: firstLine(m.caption),
            permalink: m.permalink,
            who: c.username || "someone",
            text: c.text || "",
            at: c.timestamp,
            answered: replies.some((x) => x.mine),
            replies,
          });
        }
      }),
  );
  return out;
}

async function facebook(token: string, page: string): Promise<SocialComment[]> {
  const posts = (await gget(`/${page}/posts?fields=id,message,permalink_url,comments.summary(true).limit(0)&limit=20`, token)).data || [];
  const out: SocialComment[] = [];
  await Promise.all(
    posts
      .filter((p: any) => Number(p.comments?.summary?.total_count) > 0)
      .map(async (p: any) => {
        const r = await gget(
          `/${p.id}/comments?fields=id,message,from{id,name},created_time,permalink_url,comments.limit(25){id,message,from{id,name},created_time}&filter=toplevel&order=reverse_chronological&limit=50`,
          token,
        );
        for (const c of r.data || []) {
          if (c.from?.id === page) continue;
          const replies: CommentReply[] = (c.comments?.data || []).map((x: any) => ({
            who: x.from?.name || "someone",
            text: x.message || "",
            at: x.created_time,
            mine: x.from?.id === page,
          }));
          out.push({
            platform: "facebook",
            id: c.id,
            post: firstLine(p.message),
            permalink: c.permalink_url || p.permalink_url,
            who: c.from?.name || "someone on Facebook",
            text: c.message || "",
            at: c.created_time,
            answered: replies.some((x) => x.mine),
            replies,
          });
        }
      }),
  );
  return out;
}

async function threads(token: string): Promise<SocialComment[]> {
  const list = ((await tget("/me/threads?fields=id,text,permalink,media_type&limit=25", token, false)).data || [])
    .filter((t: any) => t.media_type !== "REPOST_FACADE")
    .slice(0, 20);
  const out: SocialComment[] = [];
  await Promise.all(
    list.map(async (t: any) => {
      const r = await tget(`/${t.id}/conversation?fields=id,text,username,timestamp,permalink,replied_to,is_reply_owned_by_me&reverse=true&limit=100`, token, false);
      const all: any[] = r.data || [];
      for (const c of all) {
        if (c.is_reply_owned_by_me) continue;
        const replies: CommentReply[] = all
          .filter((x) => x.replied_to?.id === c.id)
          .map((x) => ({ who: x.username || "someone", text: x.text || "", at: x.timestamp, mine: !!x.is_reply_owned_by_me }));
        out.push({
          platform: "threads",
          id: c.id,
          post: firstLine(t.text),
          permalink: c.permalink || t.permalink,
          who: c.username || "someone",
          text: c.text || "",
          at: c.timestamp,
          answered: replies.some((x) => x.mine),
          replies,
        });
      }
    }),
  );
  return out;
}

let memo: CommentsData | null = null;
const TTL = 3 * 60_000;

/** Unanswered first, then newest. Cached for 3 minutes (cleared after a reply is sent). */
export async function getComments(fresh = false): Promise<CommentsData> {
  if (!fresh && memo && Date.now() - memo.updatedAt < TTL) return memo;
  const notes: string[] = [];
  const token = (process.env.META_PAGE_TOKEN || "").trim().replace(/^["']|["']$/g, "").replace(/\s+/g, "") || undefined;
  const ig = process.env.META_IG_USER_ID || "17841422625166764";
  const page = process.env.META_PAGE_ID || "1521303004390885";
  const tok = await threadsToken().catch(() => null);
  const jobs: [string, Promise<SocialComment[]>][] = [];
  if (token) {
    jobs.push(["Instagram", instagram(token, ig)], ["Facebook", facebook(token, page)]);
  } else notes.push("Instagram and Facebook: add META_PAGE_TOKEN in Vercel.");
  if (tok) jobs.push(["Threads", threads(tok.token)]);
  else notes.push("Threads: add THREADS_TOKEN in Vercel.");
  const comments: SocialComment[] = [];
  const results = await Promise.allSettled(jobs.map(([, p]) => p));
  results.forEach((r, i) => {
    if (r.status === "fulfilled") comments.push(...r.value);
    else notes.push(`${jobs[i][0]}: ${scrub(r.reason, 200)}`);
  });
  comments.sort((a, b) => (a.answered !== b.answered ? (a.answered ? 1 : -1) : a.at < b.at ? 1 : -1));
  memo = { comments: comments.slice(0, 80), notes, updatedAt: Date.now() };
  return memo;
}

export function forgetComments(): void {
  memo = null;
}

async function post(url: string, params: Record<string, string>, token: string): Promise<any> {
  const body = new URLSearchParams({ ...params, access_token: token });
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", body, cache: "no-store" });
  } catch (e) {
    throw new Error(scrub(e));
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(scrub(json?.error?.message || `HTTP ${res.status}`));
  return json;
}

export const REPLY_MAX: Record<CommentPlatform, number> = { instagram: 2200, facebook: 8000, threads: 500 };

/** Post one public reply under a comment. Returns the new reply's id. */
export async function sendReply(platform: CommentPlatform, id: string, text: string): Promise<string> {
  if (platform === "instagram" || platform === "facebook") {
    const token = (process.env.META_PAGE_TOKEN || "").trim().replace(/^["']|["']$/g, "").replace(/\s+/g, "") || undefined;
    if (!token) throw new Error("META_PAGE_TOKEN isn't set");
    const r = await post(`${GRAPH}/${id}/${platform === "instagram" ? "replies" : "comments"}`, { message: text }, token);
    return String(r.id || "");
  }
  const tok = await threadsToken();
  if (!tok) throw new Error("THREADS_TOKEN isn't set");
  const c = await post(`${THREADS}/me/threads`, { media_type: "TEXT", reply_to_id: id, text }, tok.token);
  if (!c.id) throw new Error("Threads didn't create the reply");
  // Threads sometimes needs a moment before a new container can be published.
  for (let i = 0; ; i++) {
    try {
      const p = await post(`${THREADS}/me/threads_publish`, { creation_id: String(c.id) }, tok.token);
      return String(p.id || "");
    } catch (e) {
      if (i >= 2) throw e;
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
}
