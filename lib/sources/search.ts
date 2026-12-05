import { failed, needsSetup, type Source } from "./types";

/**
 * Google Search Console: clicks, impressions, CTR and position, by query and page, for the last 28 days.
 * Auth: a Google Cloud service account (JSON key in GSC_SERVICE_ACCOUNT_JSON) added as a user on the property.
 * Google's data runs 2-3 days behind.
 */
export type SearchRow = { key: string; clicks: number; impressions: number; ctr: number; position: number };
export type SearchData = {
  totals: { clicks: number; impressions: number; ctr: number; position: number };
  queries: SearchRow[];
  pages: SearchRow[];
  daily: { date: string; clicks: number; impressions: number }[];
  from: string;
  to: string;
};

function b64url(input: ArrayBuffer | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function accessToken(sa: { client_email: string; private_key: string }): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(
    JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/webmasters.readonly", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }),
  );
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claim}`));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claim}.${b64url(sig)}` }),
    cache: "no-store",
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error_description || j.error || `token HTTP ${res.status}`);
  return j.access_token;
}

export async function getSearch(): Promise<Source<SearchData>> {
  const raw = process.env.GSC_SERVICE_ACCOUNT_JSON;
  const property = process.env.GSC_PROPERTY || "sc-domain:northtech.africa";
  if (!raw)
    return needsSetup(
      "Create a service account in Google Cloud (Search Console API enabled), add its email as a user on northtech.africa in Search Console (Settings > Users and permissions), and put its JSON key in GSC_SERVICE_ACCOUNT_JSON.",
    );
  try {
    const sa = JSON.parse(raw);
    const token = await accessToken(sa);
    const to = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    const q = async (dimensions: string[], rowLimit = 10) => {
      const res = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ startDate: from, endDate: to, dimensions, rowLimit }),
        next: { revalidate: 21_600 },
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message || `HTTP ${res.status}`);
      return (j.rows || []) as { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number }[];
    };
    const [tot, queries, pages, daily] = await Promise.all([q([], 1), q(["query"]), q(["page"]), q(["date"], 40)]);
    const t = tot[0] || { clicks: 0, impressions: 0, ctr: 0, position: 0 };
    const row = (r: any): SearchRow => ({ key: r.keys?.[0] || "", clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position });
    return {
      status: "live",
      data: {
        totals: { clicks: t.clicks, impressions: t.impressions, ctr: t.ctr, position: t.position },
        queries: queries.map(row),
        pages: pages.map((r) => ({ ...row(r), key: row(r).key.replace("https://northtech.africa", "") || "/" })),
        daily: daily.map((r) => ({ date: r.keys?.[0] || "", clicks: r.clicks, impressions: r.impressions })),
        from,
        to,
      },
      updatedAt: Date.now(),
    };
  } catch (e) {
    return failed(e, "Search Console");
  }
}
