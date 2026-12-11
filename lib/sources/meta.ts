import { failed, needsSetup, scrub, type Source } from "./types";

/**
 * Instagram Reels / posts and Facebook Page posts, from the Meta Graph API with the long-lived Page token.
 * Insight metric names change over time (e.g. "plays" was replaced by "views" in 2025), so each post asks for a
 * preferred set and falls back to a smaller set if Meta rejects a name; whatever Meta returns is shown as is.
 */
export const GRAPH = "https://graph.facebook.com/v21.0";

export type Post = {
  platform: "instagram" | "facebook" | "threads" | "tiktok";
  id: string;
  at: string;
  caption: string;
  permalink: string;
  thumb?: string;
  metrics: Record<string, number>;
  campaign?: string;
};

export type Totals = { posts: number; views: number; likes: number; comments: number; shares: number };
/** posts = every post found (newest first); totals = all-time sums over every post Meta returns, per platform. */
export type MetaData = { posts: Post[]; followers?: number; igUsername?: string; totals?: { instagram: Totals; facebook: Totals }; insightsError?: string; viewsKnown?: number };

/** Follow Graph API paging up to `max` items. */
async function all(path: string, token: string, max = 200): Promise<any[]> {
  const out: any[] = [];
  let r = await get(path, token);
  while (true) {
    out.push(...(r.data || []));
    const next: string | undefined = r.paging?.next;
    if (!next || out.length >= max) break;
    const res = await fetch(next, { next: { revalidate: 600 } });
    r = await res.json();
    if (!res.ok || r.error) break;
  }
  return out.slice(0, max);
}

export function sum(posts: Post[], platform: Post["platform"]): Totals {
  const t: Totals = { posts: 0, views: 0, likes: 0, comments: 0, shares: 0 };
  for (const p of posts) {
    if (p.platform !== platform) continue;
    const m = p.metrics;
    t.posts++;
    t.views += m.views || 0;
    t.likes += m.likes || 0;
    t.comments += m.comments || 0;
    t.shares += m.shares || 0;
  }
  return t;
}

export async function get(path: string, token: string): Promise<any> {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${GRAPH}${path}${sep}access_token=${encodeURIComponent(token)}`, { next: { revalidate: 600 } });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(json?.error?.message || `HTTP ${res.status}`);
  return json;
}

function campaignFrom(text: string): string | undefined {
  const m = text.match(/utm_campaign=([a-z0-9._-]+)/i);
  return m ? m[1].toLowerCase() : undefined;
}

const IG_SETS = [
  "views,reach,likes,comments,saved,shares,total_interactions",
  "reach,likes,comments,saved,shares",
  "reach,likes,comments",
];

/** The last reason Meta gave for refusing post insights (shown on the Desk instead of a silent 0). */
let insightsError: string | undefined;

async function igInsights(id: string, token: string): Promise<Record<string, number>> {
  // One call for the full set (works since the token has instagram_manage_insights, 10 Dec 2026). If Meta rejects a
  // name, views alone, then the smaller sets; a set Meta rejects is skipped, not fatal.
  const out: Record<string, number> = {};
  const read = (r: any) => {
    for (const m of r.data || []) out[m.name] = Number(m.values?.[0]?.value ?? m.total_value?.value ?? 0);
  };
  try {
    read(await get(`/${id}/insights?metric=${IG_SETS[0]}`, token));
    return out;
  } catch (e) {
    insightsError = scrub(e, 220);
  }
  for (const set of ["views", ...IG_SETS.slice(1)]) {
    try {
      read(await get(`/${id}/insights?metric=${set}`, token));
      if (set !== "views") return out;
    } catch (e) {
      insightsError = scrub(e, 220);
    }
  }
  return out;
}

/** Facebook post views: post_media_view (+ unique viewers as reach), or post_video_views if Meta refuses the first. */
async function fbInsights(id: string, token: string): Promise<Record<string, number>> {
  const sets: [string, Record<string, string>][] = [
    ["post_media_view,post_total_media_view_unique", { post_media_view: "views", post_total_media_view_unique: "reach" }],
    ["post_video_views", { post_video_views: "views" }],
  ];
  for (const [metric, names] of sets) {
    try {
      const r = await get(`/${id}/insights?metric=${metric}`, token);
      const out: Record<string, number> = {};
      for (const m of r.data || []) if (names[m.name]) out[names[m.name]] = Number(m.values?.[0]?.value ?? 0);
      if (out.views !== undefined) return out;
    } catch (e) {
      insightsError = scrub(e, 220);
    }
  }
  return {};
}

export async function getMeta(campaignBySlug: (caption: string) => string | undefined = campaignFrom): Promise<Source<MetaData>> {
  const token = (process.env.META_PAGE_TOKEN || "").trim().replace(/^["']|["']$/g, "").replace(/\s+/g, "") || undefined;
  const ig = process.env.META_IG_USER_ID || "17841422625166764";
  const page = process.env.META_PAGE_ID || "1521303004390885";
  if (!token) return needsSetup("Add META_PAGE_TOKEN (the long-lived Page token) in Vercel > north > Settings > Environment Variables, then redeploy.");
  insightsError = undefined;
  try {
    const posts: Post[] = [];
    const acct = await get(`/${ig}?fields=username,followers_count`, token).catch(() => null);
    const media = { data: await all(`/${ig}/media?fields=id,caption,timestamp,permalink,thumbnail_url,media_url,media_type,like_count,comments_count&limit=50`, token) };
    const igPosts = await Promise.all(
      (media.data || []).map(async (m: any) => ({
        platform: "instagram" as const,
        id: m.id,
        at: m.timestamp,
        caption: String(m.caption || "").slice(0, 160),
        permalink: m.permalink,
        thumb: m.thumbnail_url || (m.media_type === "IMAGE" ? m.media_url : undefined),
        // Views and reach need the instagram_manage_insights permission; likes and comments come with the post itself.
        metrics: { likes: Number(m.like_count ?? 0), comments: Number(m.comments_count ?? 0), ...(await igInsights(m.id, token)) },
        campaign: campaignBySlug(String(m.caption || "")),
      })),
    );
    posts.push(...igPosts);

    try {
      // Page posts (reels and videos are posts too). Views = post_media_view, the count Meta shows on the post (10 Dec 2026:
      // post_impressions* and video_insights total_video_views are refused for this Page; post_media_view works).
      const list = await all(
        `/${page}/posts?fields=id,message,created_time,permalink_url,full_picture,shares,comments.summary(true).limit(0),reactions.summary(true).limit(0)&limit=50`,
        token,
      );
      const fbPosts = await Promise.all(
        list.map(async (v: any) => {
          const metrics: Record<string, number> = {
            likes: Number(v.reactions?.summary?.total_count ?? 0),
            comments: Number(v.comments?.summary?.total_count ?? 0),
            shares: Number(v.shares?.count ?? 0),
          };
          Object.assign(metrics, await fbInsights(v.id, token));
          return {
            platform: "facebook" as const,
            id: v.id,
            at: v.created_time,
            caption: String(v.message || "").slice(0, 160),
            permalink: v.permalink_url || `https://www.facebook.com/${v.id}`,
            thumb: v.full_picture,
            metrics,
            campaign: campaignBySlug(String(v.message || "")),
          };
        }),
      );
      posts.push(...fbPosts);
    } catch (e) {
      // Facebook is optional; Instagram still shows.
      insightsError = scrub(e, 220);
    }

    posts.sort((a, b) => (a.at < b.at ? 1 : -1));
    const totals = { instagram: sum(posts, "instagram"), facebook: sum(posts, "facebook") };
    const viewsKnown = posts.filter((p) => p.metrics.views !== undefined).length;
    return {
      status: "live",
      data: { posts, followers: acct?.followers_count, igUsername: acct?.username, totals, viewsKnown, insightsError: viewsKnown ? undefined : insightsError },
      updatedAt: Date.now(),
    };
  } catch (e) {
    return failed(e, "Meta Graph API");
  }
}
