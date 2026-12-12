import { GRAPH } from "../sources/meta";
import { scrub } from "../sources/types";
import type { Audit } from "./types";

/**
 * Instagram profile lookup through Meta's own Business Discovery (the API, not scraping): bio, website, followers
 * and post count of another business or creator account, read with our Page token. Personal accounts return nothing.
 */
export async function lookupInstagram(username: string): Promise<NonNullable<Audit["instagramProfile"]> | { error: string }> {
  const token = (process.env.META_PAGE_TOKEN || "").trim().replace(/^["']|["']$/g, "").replace(/\s+/g, "");
  const ig = process.env.META_IG_USER_ID || "17841422625166764";
  if (!token) return { error: "META_PAGE_TOKEN isn't set" };
  const fields = `business_discovery.username(${username}){username,name,biography,website,followers_count,media_count}`;
  try {
    const r = await fetch(`${GRAPH}/${ig}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    const j = await r.json();
    if (!r.ok || j.error) return { error: scrub(j?.error?.error_user_msg || j?.error?.message || `HTTP ${r.status}`, 140) };
    const b = j.business_discovery || {};
    return { username: b.username || username, name: b.name, bio: b.biography, website: b.website, followers: b.followers_count, posts: b.media_count };
  } catch (e) {
    return { error: scrub(e, 140) };
  }
}
