import { failed, needsSetup, type Source } from "./types";

/**
 * Visits to northtech.africa from Vercel Web Analytics (the counter that has run on the site since 28 Nov 2026, before
 * the Desk's own beacon). Read with a Vercel access token through the same web-analytics endpoints Vercel's dashboard
 * uses. They aren't in Vercel's documented API, so if Vercel changes them the card says so instead of guessing.
 */
const API = "https://api.vercel.com/web-analytics/v2";

export type VercelRanked = { key: string; n: number; visitors: number };
export type VercelData = {
  visitors: number;
  views: number;
  bounceRate?: number;
  series: { label: string; pv: number; uv: number }[];
  referrers: VercelRanked[];
  pages: VercelRanked[];
  countries: VercelRanked[];
  devices: VercelRanked[];
  from: string;
  to: string;
};

const TZ = "Africa/Johannesburg";

/** Start of today in Johannesburg (UTC+2, no daylight saving), minus `days - 1` days. */
function rangeStart(days: number, now = Date.now()): Date {
  const sast = new Date(now + 2 * 3600e3);
  const midnight = Date.UTC(sast.getUTCFullYear(), sast.getUTCMonth(), sast.getUTCDate()) - 2 * 3600e3;
  return new Date(midnight - (days - 1) * 86400e3);
}

async function get(path: string, params: Record<string, string>, token: string): Promise<any> {
  const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, {
    headers: { authorization: `Bearer ${token}` },
    next: { revalidate: 300 },
  });
  if (!res.ok) throw new Error(`Vercel Analytics answered ${res.status}${res.status === 403 ? " (check the token's team access)" : ""}`);
  return res.json();
}

export async function getVercel(range: number): Promise<Source<VercelData>> {
  const token = process.env.VERCEL_TOKEN;
  const teamId = process.env.VERCEL_TEAM_ID || "team_C65y7bIyKtpWSQkchQ7Ztzpl";
  const projectId = process.env.VERCEL_PROJECT || "the-studio";
  if (!token)
    return needsSetup(
      "Add VERCEL_TOKEN (Vercel > Account Settings > Tokens, scoped to the boikanyo-mokokas-projects team) in Vercel > north > Environment Variables, then redeploy.",
    );
  const days = [1, 7, 30, 90].includes(range) ? range : 7;
  const from = rangeStart(days);
  const to = new Date();
  const base = { environment: "production", projectId, teamId, tz: TZ, filter: "{}", from: from.toISOString(), to: to.toISOString() };
  try {
    const stats = (type: string) =>
      get("stats", { ...base, type, limit: "10" }, token).then((j) =>
        ((j?.data || []) as { key: string; total: number; devices: number }[]).map((r) => ({ key: r.key || "(none)", n: r.total, visitors: r.devices })),
      );
    const [overview, ts, referrers, pages, countries, devices] = await Promise.all([
      get("overview", { ...base, withBounceRate: "true" }, token),
      get("timeseries", base, token),
      stats("referrer"),
      stats("path"),
      stats("country"),
      stats("device_type"),
    ]);
    const sum = overview?.queryResults?.summary?.[0] || {};
    // Hourly buckets from Vercel: one point per hour for "today", otherwise added up into days (Johannesburg time).
    const hourly = ((ts?.data?.groups?.all || []) as { key: string; total: number; devices: number }[]).map((p) => ({
      at: Date.parse(p.key),
      pv: p.total || 0,
      uv: p.devices || 0,
    }));
    let series: VercelData["series"];
    if (days === 1) {
      series = hourly.map((p) => ({ label: new Date(p.at + 2 * 3600e3).toISOString().slice(11, 13) + "h", pv: p.pv, uv: p.uv }));
    } else {
      const byDay = new Map<string, { pv: number; uv: number }>();
      for (const p of hourly) {
        const day = new Date(p.at + 2 * 3600e3).toISOString().slice(5, 10);
        const d = byDay.get(day) || { pv: 0, uv: 0 };
        d.pv += p.pv;
        // Hourly visitor counts can't be added into an exact daily count; the sum is an upper bound, shown as such.
        d.uv += p.uv;
        byDay.set(day, d);
      }
      series = [...byDay].map(([label, v]) => ({ label, ...v }));
    }
    return {
      status: "live",
      updatedAt: Date.now(),
      data: {
        visitors: Number(sum.devices ?? overview?.devices ?? 0),
        views: Number(sum.total ?? overview?.total ?? 0),
        bounceRate: typeof overview?.bounceRate === "number" ? overview.bounceRate : undefined,
        series,
        referrers,
        pages,
        countries,
        devices,
        from: from.toISOString(),
        to: to.toISOString(),
      },
    };
  } catch (e) {
    return failed(e, "Vercel Analytics");
  }
}
