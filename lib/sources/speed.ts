import { failed, type Source } from "./types";

/** PageSpeed Insights (Lighthouse lab test + real-user field data when Google has it). Cached for 24 hours. */
export type SpeedRun = {
  strategy: "mobile" | "desktop";
  score: number | null;
  lcp?: number;
  inp?: number;
  cls?: number;
  fcp?: number;
  tbt?: number;
  field?: { lcp?: number; inp?: number; cls?: number; overall?: string };
  testedAt: string;
};

async function run(strategy: "mobile" | "desktop"): Promise<SpeedRun> {
  // `/?measure` skips the site's entrance (the-studio lib/motion/boot.ts); without it PageSpeed scores /enter, not home.
  const site = `${(process.env.SITE_URL || "https://northtech.africa").replace(/\/+$/, "")}/?measure`;
  const key = process.env.PAGESPEED_API_KEY ? `&key=${process.env.PAGESPEED_API_KEY}` : "";
  const res = await fetch(
    `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(site)}&strategy=${strategy}&category=performance${key}`,
    { next: { revalidate: 86_400 } },
  );
  const j = await res.json();
  if (!res.ok || j.error) throw new Error(j?.error?.message || `HTTP ${res.status}`);
  const a = j.lighthouseResult?.audits || {};
  const f = j.loadingExperience?.metrics;
  return {
    strategy,
    score: j.lighthouseResult?.categories?.performance?.score != null ? Math.round(j.lighthouseResult.categories.performance.score * 100) : null,
    lcp: a["largest-contentful-paint"]?.numericValue,
    cls: a["cumulative-layout-shift"]?.numericValue,
    fcp: a["first-contentful-paint"]?.numericValue,
    tbt: a["total-blocking-time"]?.numericValue,
    field: f
      ? {
          lcp: f.LARGEST_CONTENTFUL_PAINT_MS?.percentile,
          inp: f.INTERACTION_TO_NEXT_PAINT?.percentile,
          cls: f.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile != null ? f.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100 : undefined,
          overall: j.loadingExperience?.overall_category,
        }
      : undefined,
    testedAt: j.analysisUTCTimestamp,
  };
}

export async function getSpeed(): Promise<Source<SpeedRun[]>> {
  try {
    const runs = await Promise.all([run("mobile"), run("desktop")]);
    return { status: "live", data: runs, updatedAt: Date.now() };
  } catch (e) {
    return failed(e, "PageSpeed Insights");
  }
}
