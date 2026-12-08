/** Small, dependency-free classifiers for the collector. Nothing here identifies a person. */

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|headless|lighthouse|pagespeed|vercel|curl|wget|python|node-fetch|axios|go-http|java\/|monitor|uptime|scan|httpclient/i;

export function isBot(ua: string): boolean {
  return !ua || BOT.test(ua);
}

export function device(ua: string): "mobile" | "tablet" | "desktop" {
  if (/ipad|tablet|kindle|silk|playbook|(android(?!.*mobile))/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return "mobile";
  return "desktop";
}

export function browser(ua: string): string {
  if (/instagram/i.test(ua)) return "Instagram in-app";
  if (/fban|fbav|fb_iab/i.test(ua)) return "Facebook in-app";
  if (/linkedinapp/i.test(ua)) return "LinkedIn in-app";
  if (/tiktok|musical_ly|bytedance/i.test(ua)) return "TikTok in-app";
  if (/edg\//i.test(ua)) return "Edge";
  if (/opr\/|opera/i.test(ua)) return "Opera";
  if (/samsungbrowser/i.test(ua)) return "Samsung Internet";
  if (/firefox|fxios/i.test(ua)) return "Firefox";
  if (/chrome|crios/i.test(ua)) return "Chrome";
  if (/safari/i.test(ua)) return "Safari";
  return "Other";
}

/** The referring site, normalised: m.facebook.com and l.facebook.com both count as facebook.com. */
export function refHost(ref: string, ownHosts: string[]): string {
  if (!ref) return "direct";
  let host = "";
  try {
    host = new URL(ref).hostname.toLowerCase();
  } catch {
    return "direct";
  }
  host = host.replace(/^www\./, "");
  if (ownHosts.some((h) => host === h || host.endsWith("." + h))) return "";
  if (/(^|\.)facebook\.com$|^fb\.me$|(^|\.)fb\.com$/.test(host)) return "facebook.com";
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram.com";
  if (/(^|\.)linkedin\.com$|^lnkd\.in$/.test(host)) return "linkedin.com";
  if (/^t\.co$|(^|\.)x\.com$|(^|\.)twitter\.com$/.test(host)) return "x.com";
  if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok.com";
  // AI assistants first: gemini.google.com would otherwise count as Google search (GEO roadmap, 8 Dec 2026).
  if (/(^|\.)chatgpt\.com$|(^|\.)openai\.com$/.test(host)) return "chatgpt.com";
  if (/(^|\.)perplexity\.ai$/.test(host)) return "perplexity.ai";
  if (/^(gemini|bard)\.google\.com$/.test(host)) return "gemini";
  if (/^copilot\.microsoft\.com$|^copilot\.cloud\.microsoft$/.test(host)) return "copilot";
  if (/(^|\.)claude\.ai$/.test(host)) return "claude.ai";
  if (/(^|\.)google\.[a-z.]+$/.test(host)) return "google";
  if (/(^|\.)bing\.com$/.test(host)) return "bing.com";
  return host;
}

/** Trim a value to something safe to use as a counter field. */
export function clean(v: unknown, max = 80): string {
  return String(v ?? "")
    .replace(/[\u0000-\u001f]/g, "")
    .trim()
    .slice(0, max);
}

/** Only the path: no query string (it can carry personal data), no fragment. */
export function cleanPath(p: unknown): string {
  const s = clean(p, 200);
  const path = s.split(/[?#]/)[0] || "/";
  return path.startsWith("/") ? path : "/" + path;
}

/**
 * Visits sent by an AI assistant, by referrer or by the utm_source it adds to its links (ChatGPT adds
 * utm_source=chatgpt.com). Used by the Desk's "AI assistants" card.
 */
const AI_KEYS = /^(chatgpt(\.com)?|openai|perplexity(\.ai)?|gemini|copilot|claude(\.ai)?)$/;
export function aiSource(key: string): string | null {
  const k = key.toLowerCase();
  if (!AI_KEYS.test(k)) return null;
  if (k.startsWith("chatgpt") || k === "openai") return "chatgpt.com";
  if (k.startsWith("perplexity")) return "perplexity.ai";
  if (k.startsWith("claude")) return "claude.ai";
  return k;
}
