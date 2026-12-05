import { failed, needsSetup, type Source } from "./types";

/**
 * Instagram Reels / posts and Facebook Page videos, from the Meta Graph API with the long-lived Page token.
 * Insight metric names change over time (e.g. "plays" was replaced by "views" in 2025), so each post asks for a
 * preferred set and falls back to a smaller set if Meta rejects a name; whatever Meta returns is shown as is.
 */
const GRAPH = "https://graph.facebook.com/v21.0";

export type Post = {
  platform: "instagram" | "facebook";
  id: string;
  at: string;
  caption: string;
  permalink: string;
  thumb?: string;
  metrics: Record<string, number>;
  campaign?: string;
};

export type MetaData = { posts: Post[]; followers?: number; igUsername?: string };

async function get(path: string, token: string): Promise<any> {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${GRAPH}${path}${sep}access_token=${encodeURIComponent(token)}`, { next: { revalidate: 900 } });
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

async function igInsights(id: string, token: string): Promise<Record<string, number>> {
  for (const set of IG_SETS) {
    try {
      const r = await get(`/${id}/insights?metric=${set}`, token);
      const out: Record<string, number> = {};
      for (const m of r.data || []) out[m.name] = Number(m.values?.[0]?.value ?? m.total_value?.value ?? 0);
      return out;
    } catch {
      // try the next, smaller set
    }
  }
  return {};
}

export async function getMeta(campaignBySlug: (caption: string) => string | undefined = campaignFrom): Promise<Source<MetaData>> {
  const token = process.env.META_PAGE_TOKEN;
  const ig = process.env.META_IG_USER_ID || "17841422625166764";
  const page = process.env.META_PAGE_ID || "1521303004390885";
  if (!token) return needsSetup("Add META_PAGE_TOKEN (the long-lived Page token) in Vercel > north > Settings > Environment Variables, then redeploy.");
  try {
    const posts: Post[] = [];
    const acct = await get(`/${ig}?fields=username,followers_count`, token).catch(() => null);
    const media = await get(`/${ig}/media?fields=id,caption,timestamp,permalink,thumbnail_url,media_url,media_type,like_count,comments_count&limit=20`, token);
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
      const vids = await get(`/${page}/videos?fields=id,description,created_time,permalink_url,picture&limit=20`, token);
      const fbPosts = await Promise.all(
        (vids.data || []).map(async (v: any) => {
          let metrics: Record<string, number> = {};
          try {
            const r = await get(`/${v.id}/video_insights?metric=total_video_views,total_video_impressions_unique,total_video_reactions_by_type_total`, token);
            for (const m of r.data || []) {
              const val = m.values?.[0]?.value;
              metrics[m.name.replace("total_video_", "")] =
                typeof val === "object" && val ? Object.values(val as Record<string, number>).reduce((a, b) => a + Number(b), 0) : Number(val || 0);
            }
          } catch {
            metrics = {};
          }
          return {
            platform: "facebook" as const,
            id: v.id,
            at: v.created_time,
            caption: String(v.description || "").slice(0, 160),
            permalink: v.permalink_url ? `https://www.facebook.com${v.permalink_url}` : `https://www.facebook.com/${v.id}`,
            thumb: v.picture,
            metrics,
            campaign: campaignBySlug(String(v.description || "")),
          };
        }),
      );
      posts.push(...fbPosts);
    } catch {
      // Facebook videos are optional; Instagram still shows.
    }

    posts.sort((a, b) => (a.at < b.at ? 1 : -1));
    return { status: "live", data: { posts, followers: acct?.followers_count, igUsername: acct?.username }, updatedAt: Date.now() };
  } catch (e) {
    return failed(e, "Meta Graph API");
  }
}
