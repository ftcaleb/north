
export type Ranked = { key: string; n: number; briefs?: number };
export type Point = { label: string; pv: number; uv: number };
export type LiveEvent = {
  t: "pv" | "brief";
  at: number;
  path: string;
  source: string;
  ref: string;
  camp: string;
  med: string;
  country: string;
  city: string;
  dev: string;
  br: string;
  v: string;
};
export type Stats = {
  ok: boolean;
  reason?: string;
  range: number;
  now: number;
  liveNow: number;
  today: { pv: number; uv: number; briefs: number };
  yesterday: { pv: number; uv: number; briefs: number };
  total: { pv: number; uv: number; briefs: number };
  series: Point[];
  pages: Ranked[];
  sources: Ranked[];
  referrers: Ranked[];
  campaigns: Ranked[];
  countries: Ranked[];
  devices: Ranked[];
  browsers: Ranked[];
  feed: LiveEvent[];
};

import { dbConfig, rpc } from "@/lib/db";

export async function getStats(range: number): Promise<Stats> {
  const now = Date.now();
  const base: Stats = {
    ok: false,
    range,
    now,
    liveNow: 0,
    today: { pv: 0, uv: 0, briefs: 0 },
    yesterday: { pv: 0, uv: 0, briefs: 0 },
    total: { pv: 0, uv: 0, briefs: 0 },
    series: [],
    pages: [],
    sources: [],
    referrers: [],
    campaigns: [],
    countries: [],
    devices: [],
    browsers: [],
    feed: [],
  };
  if (!dbConfig()) return { ...base, reason: "The visit store isn't connected yet: add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel, then redeploy." };
  try {
    const d = await rpc<Omit<Stats, "ok" | "range" | "now">>("desk_stats", { range_days: range });
    return { ...base, ...d, ok: true, range, now };
  } catch (e) {
    return { ...base, reason: e instanceof Error ? e.message.slice(0, 200) : "the visit store didn't answer" };
  }
}
