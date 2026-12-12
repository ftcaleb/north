import { domainOf, pickEmails, pickInstagram, pickPhones, pickWhatsApp } from "./clean";
import { scrub } from "../sources/types";
import type { Audit } from "./types";

/**
 * The site check: opens a business's home page (and its contact page when the home page has no email), the way a
 * visitor's browser would, and records plain facts. PageSpeed's mobile test runs alongside. One normal page load per
 * site, identified as the NorthTech site check; nothing is submitted and no forms are touched.
 */
const UA = "Mozilla/5.0 (compatible; NorthTechSiteCheck/1.0; +https://northtech.africa)";
const MAX_BYTES = 1_500_000;

async function grab(url: string, ms = 12_000): Promise<{ html: string; status: number; finalUrl: string; loadMs: number; bytes: number }> {
  const t0 = Date.now();
  const res = await fetch(url, { redirect: "follow", headers: { "user-agent": UA, accept: "text/html,*/*;q=0.8" }, signal: AbortSignal.timeout(ms), cache: "no-store" });
  const reader = res.body?.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  if (reader) {
    while (bytes < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      bytes += value.length;
    }
    reader.cancel().catch(() => undefined);
  }
  const html = new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
  return { html, status: res.status, finalUrl: res.url || url, loadMs: Date.now() - t0, bytes };
}

function builderOf(html: string): string | undefined {
  const gen = html.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)/i)?.[1] || "";
  if (/wix/i.test(gen) || /static\.wixstatic\.com|wix-code/i.test(html)) return "Wix";
  if (/squarespace/i.test(gen) || /static1\.squarespace\.com/i.test(html)) return "Squarespace";
  if (/godaddy|websites\.godaddy/i.test(gen + html.slice(0, 20000))) return "GoDaddy's site builder";
  if (/weebly/i.test(gen + html.slice(0, 20000))) return "Weebly";
  if (/webflow/i.test(gen)) return undefined; // a good builder; not a reason
  if (/wordpress/i.test(gen) || /\/wp-content\//i.test(html)) {
    const v = gen.match(/WordPress\s+([\d.]+)/i)?.[1];
    return v && Number(v.split(".")[0]) < 6 ? `WordPress ${v} (outdated)` : undefined;
  }
  return undefined;
}

function copyrightYear(html: string): number | undefined {
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, " ");
  const years = [...text.matchAll(/(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?((?:19|20)\d{2})/gi)].map((m) => Number(m[1]));
  return years.length ? Math.max(...years) : undefined;
}

async function pagespeed(url: string): Promise<{ score?: number; lcpMs?: number; error?: string }> {
  const key = process.env.PAGESPEED_API_KEY ? `&key=${process.env.PAGESPEED_API_KEY}` : "";
  try {
    const r = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance${key}`, {
      signal: AbortSignal.timeout(45_000),
      cache: "no-store",
    });
    const j = await r.json();
    if (!r.ok) return { error: scrub(j?.error?.message || `PageSpeed ${r.status}`, 120) };
    const s = j?.lighthouseResult?.categories?.performance?.score;
    const lcp = j?.lighthouseResult?.audits?.["largest-contentful-paint"]?.numericValue;
    return { score: typeof s === "number" ? Math.round(s * 100) : undefined, lcpMs: typeof lcp === "number" ? Math.round(lcp) : undefined };
  } catch (e) {
    return { error: scrub(e, 120) };
  }
}

export async function auditSite(website: string): Promise<Audit> {
  const a: Audit = { checkedAt: new Date().toISOString(), url: website, reachable: false };
  const speed = pagespeed(website);
  try {
    let page = await grab(website).catch(async (e) => {
      // Some old sites only answer on http://
      if (website.startsWith("https://")) return grab(website.replace(/^https:/, "http:"));
      throw e;
    });
    a.status = page.status;
    a.finalUrl = page.finalUrl;
    a.reachable = page.status < 400 && page.html.length > 200;
    a.https = page.finalUrl.startsWith("https://");
    a.loadMs = page.loadMs;
    a.bytes = page.bytes;
    const html = page.html;
    a.title = (html.match(/<title[^>]*>([^<]{1,200})<\/title>/i)?.[1] || "").trim() || undefined;
    a.description = /<meta[^>]+name=["']description["'][^>]+content=["'][^"']{10,}/i.test(html);
    a.viewport = /<meta[^>]+name=["']viewport["']/i.test(html);
    a.builder = builderOf(html);
    a.copyrightYear = copyrightYear(html);
    a.form = /<form[\s>]/i.test(html);
    const domain = domainOf(page.finalUrl);
    a.emails = pickEmails(html, domain);
    a.phones = pickPhones(html);
    a.whatsapp = pickWhatsApp(html) || undefined;
    a.instagram = pickInstagram(html) || undefined;
    if (a.reachable && (!a.emails.length || !a.form)) {
      const contact = html.match(/href=["']([^"']*contact[^"']*)["']/i)?.[1];
      if (contact) {
        try {
          const cu = new URL(contact, page.finalUrl).toString();
          if (domainOf(cu) === domain) {
            const c = await grab(cu, 8_000);
            if (!a.emails.length) a.emails = pickEmails(c.html, domain);
            if (!a.form) a.form = /<form[\s>]/i.test(c.html);
            if (!a.phones.length) a.phones = pickPhones(c.html);
            if (!a.whatsapp) a.whatsapp = pickWhatsApp(c.html) || undefined;
          }
        } catch {
          // The contact page didn't open: the home page's facts stand.
        }
      }
    }
  } catch (e) {
    a.error = /timeout|aborted/i.test(String(e)) ? "didn't load within 12 s" : /ENOTFOUND|getaddrinfo/i.test(String(e)) ? "the address doesn't exist any more" : scrub(e, 80);
  }
  const ps = await speed;
  if (a.reachable) {
    a.mobileScore = ps.score;
    a.lcpMs = ps.lcpMs;
    if (ps.error) a.pagespeedError = ps.error;
  }
  return a;
}
