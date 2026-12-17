/**
 * Plain helpers with no imports, so they run under node --test: turning what people paste or the finder returns into
 * one website, one domain, one email, one phone number in +27 form, one Instagram username.
 */

const SOCIAL = /(^|\.)(facebook|instagram|tiktok|linkedin|twitter|x|youtube|wa|whatsapp|linktr|google|goo|maps\.app)\.(com|me|ee|gl|co)$/i;
const DIRECTORY = /(^|\.)(yellowpages|brabys|snupit|hellopeter|cylex|businesslist|gumtree|property24|privateproperty|indeed|careers24|pnet|linkedin|etenders)\./i;

/** A web address as https://host/path without query or fragment, or "" when it isn't one. */
export function cleanWebsite(raw: string | undefined): string {
  let s = (raw || "").trim();
  if (!s || /\s/.test(s) || s.startsWith("@")) return "";
  if (!/^https?:\/\//i.test(s)) {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s)) return "";
    s = `https://${s}`;
  }
  try {
    const u = new URL(s);
    if (!/\./.test(u.hostname)) return "";
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.protocol}//${u.hostname.toLowerCase()}${path}`;
  } catch {
    return "";
  }
}

/** The business's own domain (www. dropped), or null when the address is a social profile or a directory listing. */
export function domainOf(website: string): string | null {
  if (!website) return null;
  try {
    const host = new URL(website).hostname.toLowerCase().replace(/^www\./, "");
    if (SOCIAL.test(host) || DIRECTORY.test(host)) return null;
    return host;
  } catch {
    return null;
  }
}

/** An Instagram username from "@name", "name" or an instagram.com link; "" otherwise. */
export function cleanInstagram(raw: string | undefined): string {
  const s = (raw || "").trim();
  const m = s.match(/instagram\.com\/([A-Za-z0-9._]{1,30})/i) || s.match(/^@?([A-Za-z0-9._]{1,30})$/);
  if (!m) return "";
  const u = m[1].toLowerCase().replace(/\.+$/, "");
  return ["p", "reel", "explore", "accounts", "stories"].includes(u) ? "" : u;
}

/** A South African number in +27 form, or "" when it doesn't look like one. */
export function cleanPhone(raw: string | undefined): string {
  let d = (raw || "").replace(/[^\d+]/g, "");
  if (!d) return "";
  if (d.startsWith("+")) d = d.slice(1);
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0") && d.length === 10) d = `27${d.slice(1)}`;
  if (!/^27\d{9}$/.test(d)) return "";
  return `+${d}`;
}

/** A plausible email address, lower-cased; image file names and example addresses are dropped. */
export function cleanEmail(raw: string | undefined): string {
  const s = (raw || "").trim().toLowerCase().replace(/^mailto:/, "").split("?")[0];
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(s)) return "";
  if (/\.(png|jpe?g|gif|webp|svg)$/.test(s) || /(example|domain|email|sentry|wixpress)\./.test(s.split("@")[1])) return "";
  // Never the website host's or builder's own addresses (17 Dec 2026: a Dorik site's "abuse@dorik.io" was picked up).
  if (/^(abuse|postmaster|hostmaster|noreply|no-reply|donotreply|do-not-reply|dmca|privacy|legal|webmaster)@/.test(s)) return "";
  if (/(^|\.)(dorik\.io|wix\.com|wixsite\.com|site123\.(com|me)|weebly\.com|wordpress\.(com|org)|yola\.com|yolasite\.com|godaddy\.com|squarespace\.com|webnode\.\w+|jimdo\.com|azurewebsites\.net|vercel\.app|netlify\.app)$/.test(s.split("@")[1])) return "";
  return s;
}

/** Email addresses written in a page, best first: info@/hello@/sales@/contact@ on the site's own domain. */
export function pickEmails(html: string, domain: string | null): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    const e = cleanEmail(m[0]);
    if (e) found.add(e);
  }
  const rank = (e: string) =>
    (domain && e.endsWith(`@${domain}`) ? 0 : 2) + (/^(info|hello|sales|contact|admin|enquiries|office)@/.test(e) ? 0 : 1);
  return [...found].sort((a, b) => rank(a) - rank(b)).slice(0, 5);
}

/** Phone numbers from tel: links, in +27 form. */
export function pickPhones(html: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/href=["']tel:([^"']+)["']/gi)) {
    const p = cleanPhone(decodeURIComponent(m[1]));
    if (p) out.add(p);
  }
  return [...out].slice(0, 3);
}

/** The number behind a wa.me / api.whatsapp.com link, in +27 form. */
export function pickWhatsApp(html: string): string {
  const m = html.match(/(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=|whatsapp:\/\/send\?phone=)\+?(\d{9,13})/i);
  return m ? cleanPhone(m[1]) : "";
}

/** The site's own Instagram profile, if it links one. */
export function pickInstagram(html: string): string {
  for (const m of html.matchAll(/instagram\.com\/([A-Za-z0-9._]{1,30})/gi)) {
    const u = cleanInstagram(`@${m[1]}`);
    if (u) return u;
  }
  return "";
}

/** One pasted line: a website, an @username / instagram link, or "Name, website/phone, city". */
export function parseLine(line: string): { website?: string; instagram?: string; name?: string; phone?: string } | null {
  const s = line.trim();
  if (!s) return null;
  if (/instagram\.com\//i.test(s) || /^@[A-Za-z0-9._]+$/.test(s)) {
    const ig = cleanInstagram(s);
    return ig ? { instagram: ig } : null;
  }
  const parts = s.split(/\s*[,|;\t]\s*/);
  const out: { website?: string; instagram?: string; name?: string; phone?: string } = {};
  for (const p of parts) {
    const w = cleanWebsite(p);
    if (w && !out.website) {
      out.website = w;
      continue;
    }
    const ph = cleanPhone(p);
    if (ph && !out.phone) {
      out.phone = ph;
      continue;
    }
    if (!out.name && p.length >= 2) out.name = p.slice(0, 120);
  }
  return out.website || out.name ? out : null;
}

/** A free website-builder address instead of the business's own domain, e.g. name.wixsite.com. */
export function freeBuilderHost(website: string | undefined): string | null {
  try {
    const h = new URL(website || "").hostname.toLowerCase();
    return /\.(wixsite\.com|site123\.me|weebly\.com|wordpress\.com|blogspot\.com|yolasite\.com|webnode\.\w+|dorik\.io|jimdosite\.com|azurewebsites\.net|business\.site|za\.live)$/.test(h) ? h : null;
  } catch {
    return null;
  }
}
