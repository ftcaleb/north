import type { Audit } from "./types";
import { freeBuilderHost } from "./clean.ts";

/**
 * The prospect score, 0 to 10, from plain rules (no AI key). Each point comes with a reason in plain words, shown on
 * the Desk as it is. 7 and up goes on the shortlist. A business we have no way to reach can't go above 5.
 */
export const SHORTLIST_AT = 6; // 7 until 17 Dec 2026: a no-website business in a target sector scored 6 and never made it

export type ScoreInput = {
  audit: Audit | null;
  hasWebsite: boolean;
  sector: string;
  city: string;
  contact: { email: boolean; phone: boolean; whatsapp: boolean; instagram: boolean };
  signals: string[]; // signal kinds: "tender", "job_post", ...
  now?: Date;
};

const TARGETS = /(training|academy|college|skills|estate|property|realt|logistic|freight|courier|transport|clinic|medical|dental|physio|school|pre-?school|crèche|creche|daycare|day care|tutor|driving|music|construct|build|contractor|civil|plumb|electric|roof|attorney|law|legal|conveyanc)/i;
const GAUTENG = /(johannesburg|joburg|jhb|sandton|randburg|rosebank|midrand|fourways|soweto|roodepoort|centurion|pretoria|tshwane|kempton|benoni|boksburg|germiston|alberton|edenvale|bedfordview|gauteng|springs|brakpan|nigel|east rand|ekurhuleni|tembisa|mabopane|soshanguve|akasia|hatfield|krugersdorp|mogale|randfontein|vereeniging|vanderbijlpark|sebokeng|bryanston|northcliff|kyalami|lonehill|honeydew|alexandra|diepsloot|irene|olifantsfontein)/i;

export function scoreProspect(x: ScoreInput): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let pts = 0;
  const add = (n: number, why: string) => {
    pts += n;
    reasons.push(why);
  };
  const a = x.audit;
  const year = (x.now || new Date()).getFullYear();

  if (!x.hasWebsite) add(4, "No website: customers can only find a listing or a social page");
  else if (a && !a.reachable && [401, 403, 429].includes(Number(a.status))) reasons.push(`The site blocked our check (error ${a.status}): open it yourself before mentioning it`);
  else if (a && !a.reachable) add(3, `Website doesn't open${a.error ? ` (${a.error})` : a.status ? ` (error ${a.status})` : ""}`);
  else if (a) {
    const free = freeBuilderHost(a.url);
    if (free) add(4, `On a free builder address (${free}), not its own domain`);
    if (a.https === false) add(2, "No secure padlock (no HTTPS): browsers warn visitors");
    if (typeof a.mobileScore === "number") {
      if (a.mobileScore < 50) add(2, `Slow on phones: speed score ${a.mobileScore}/100`);
      else if (a.mobileScore < 80) add(1, `Average on phones: speed score ${a.mobileScore}/100`);
    } else if (typeof a.loadMs === "number" && a.loadMs > 4000) add(1, `Home page took ${(a.loadMs / 1000).toFixed(1)} s to load`);
    if (a.viewport === false) add(2, "Not built for phones (no mobile layout)");
    if (a.copyrightYear && a.copyrightYear <= year - 3) add(1, `Footer still says © ${a.copyrightYear}`);
    if (a.form === false && !(a.emails && a.emails.length)) add(1, "No enquiry form or email address on the site");
    if (!a.title || a.description === false) add(1, "Missing a page title or Google description");
    if (a.builder && !freeBuilderHost(a.url)) add(1, `Built on ${a.builder}`);
  }
  if (TARGETS.test(x.sector)) add(1, `Target sector: ${x.sector}`);
  if (GAUTENG.test(x.city)) add(1, `In Gauteng: ${x.city}`);
  if (x.signals.includes("tender")) add(2, "Has an open tender for web or IT work");
  if (x.signals.includes("job_post")) add(2, "Hiring for a marketing or web role");

  let score = Math.max(0, Math.min(10, pts));
  const reachable = x.contact.email || x.contact.phone || x.contact.whatsapp || x.contact.instagram;
  if (!reachable && score > 5) {
    score = 5;
    reasons.push("No email, phone, WhatsApp or Instagram found yet, so held at 5");
  }
  return { score, reasons };
}
