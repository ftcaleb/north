import { dbConfig, rest } from "../db";
import { sum, type Post, type Totals } from "./meta";
import { failed, needsSetup, scrub, type Source } from "./types";

/**
 * TikTok (12 Dec 2026): our own videos with views, likes, comments and shares, through TikTok's Login Kit and
 * video list API (all six scopes are requested at sign-in: see SCOPES). The app runs in TikTok's sandbox, which needs no app review
 * and works for up to 10 accounts we own (the NorthTech TikTok is added there as a target user).
 *
 * Connecting: the owner opens /api/tiktok/connect once (Desk login required), signs in to TikTok and allows it.
 * TikTok's access token lasts 24 hours and its refresh token a year; both live in Supabase (desk_secrets, key
 * "tiktok") and the access token is renewed whenever it's within 10 minutes of running out. Tokens are never logged
 * or sent to the page.
 */
const AUTH = "https://www.tiktok.com/v2/auth/authorize/";
const API = "https://open.tiktokapis.com/v2";
// Asked for once at sign-in, so later features need no second sign-in: profile and follower stats, and drafts and
// direct posts for when autopost.py posts to TikTok itself (public direct posts still need TikTok's audit).
const SCOPES = "user.info.basic,user.info.profile,user.info.stats,video.list,video.upload,video.publish";
const FIELDS = "id,create_time,cover_image_url,share_url,video_description,title,view_count,like_count,comment_count,share_count";

export type TikTokData = { posts: Post[]; totals: Totals; name?: string };
type Stored = { access: string; accessExp: number; refresh: string; refreshExp: number; openId: string };

export function tiktokApp(): { key: string; secret: string } | null {
  const key = (process.env.TIKTOK_CLIENT_KEY || "").trim();
  const secret = (process.env.TIKTOK_CLIENT_SECRET || "").trim();
  return key && secret ? { key, secret } : null;
}

export function tiktokAuthUrl(redirect: string, state: string): string {
  const app = tiktokApp();
  if (!app) throw new Error("TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET aren't set");
  const q = new URLSearchParams({ client_key: app.key, scope: SCOPES, response_type: "code", redirect_uri: redirect, state });
  return `${AUTH}?${q}`;
}

async function load(): Promise<Stored | null> {
  const row = (await (await rest("desk_secrets?key=eq.tiktok&select=value")).json())[0];
  if (!row?.value) return null;
  try {
    return JSON.parse(row.value) as Stored;
  } catch {
    return null;
  }
}

async function save(t: Stored): Promise<void> {
  await rest("desk_secrets?on_conflict=key", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: JSON.stringify({ key: "tiktok", value: JSON.stringify(t), issued_at: new Date().toISOString(), env_hash: "", updated_at: new Date().toISOString() }),
  });
}

async function tokenCall(fields: Record<string, string>): Promise<Stored> {
  const app = tiktokApp();
  if (!app) throw new Error("TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET aren't set");
  const res = await fetch(`${API}/oauth/token/`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "cache-control": "no-cache" },
    body: new URLSearchParams({ client_key: app.key, client_secret: app.secret, ...fields }),
    cache: "no-store",
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error || !j.access_token) throw new Error(scrub(j.error_description || j.error || `TikTok token HTTP ${res.status}`));
  const now = Date.now();
  return {
    access: j.access_token,
    accessExp: now + Number(j.expires_in || 86_400) * 1000,
    refresh: j.refresh_token,
    refreshExp: now + Number(j.refresh_expires_in || 31_536_000) * 1000,
    openId: j.open_id || "",
  };
}

/** Swap the code TikTok sent back for tokens and store them. */
export async function tiktokConnect(code: string, redirect: string): Promise<void> {
  await save(await tokenCall({ code, grant_type: "authorization_code", redirect_uri: redirect }));
  memo = null;
}

/** A working access token, renewed first if it's close to running out. Null when TikTok was never connected. */
async function accessToken(): Promise<string | null> {
  const t = await load();
  if (!t) return null;
  if (t.accessExp - Date.now() > 10 * 60_000) return t.access;
  if (t.refreshExp < Date.now()) throw new Error("the TikTok sign-in ran out (it lasts a year): open /api/tiktok/connect again");
  const fresh = await tokenCall({ grant_type: "refresh_token", refresh_token: t.refresh });
  await save({ ...fresh, openId: fresh.openId || t.openId });
  return fresh.access;
}

async function call(path: string, token: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`${API}${path}`, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers as Record<string, string>) }, cache: "no-store" });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || (j.error && j.error.code && j.error.code !== "ok")) throw new Error(scrub(j.error?.message || `HTTP ${res.status}`));
  return j.data || {};
}

let memo: { v: Source<TikTokData>; at: number } | null = null;

/** Our TikTok videos (up to 100, newest first) with their numbers. Cached for 10 minutes. */
export async function getTikTok(): Promise<Source<TikTokData>> {
  if (!tiktokApp()) return needsSetup("Add TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET (from the TikTok developer app) in Vercel, redeploy, then open /api/tiktok/connect.");
  if (!dbConfig()) return needsSetup("TikTok needs Supabase connected to keep its sign-in.");
  if (memo && Date.now() - memo.at < 10 * 60_000) return memo.v;
  let token: string | null;
  try {
    token = await accessToken();
  } catch (e) {
    return failed(e, "TikTok sign-in");
  }
  if (!token) return needsSetup("Connect TikTok: open /api/tiktok/connect on the Desk and allow it (once).");
  try {
    const me = await call("/user/info/?fields=open_id,display_name", token).catch(() => null);
    const videos: any[] = [];
    let cursor: number | undefined;
    for (let page = 0; page < 5; page++) {
      const d = await call(`/video/list/?fields=${FIELDS}`, token, { method: "POST", body: JSON.stringify(cursor ? { max_count: 20, cursor } : { max_count: 20 }) });
      videos.push(...(d.videos || []));
      if (!d.has_more || !d.cursor) break;
      cursor = d.cursor;
    }
    const posts: Post[] = videos.map((v) => ({
      platform: "tiktok" as const,
      id: String(v.id),
      at: new Date(Number(v.create_time || 0) * 1000).toISOString(),
      caption: String(v.title || v.video_description || "").slice(0, 160),
      permalink: v.share_url || "https://www.tiktok.com/",
      thumb: v.cover_image_url || undefined,
      metrics: { views: Number(v.view_count || 0), likes: Number(v.like_count || 0), comments: Number(v.comment_count || 0), shares: Number(v.share_count || 0) },
    }));
    posts.sort((a, b) => (a.at < b.at ? 1 : -1));
    const v: Source<TikTokData> = { status: "live", data: { posts, totals: sum(posts, "tiktok"), name: me?.user?.display_name }, updatedAt: Date.now() };
    memo = { v, at: Date.now() };
    return v;
  } catch (e) {
    return failed(e, "TikTok API");
  }
}
