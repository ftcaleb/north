import type { Audit } from "./types";
import { freeBuilderHost } from "./clean.ts";

/**
 * The first message to a business, written from what the site check actually found (no AI key, no templates that
 * could be sent to anyone). Plain English in Caleb's voice: who he is, the one or two real problems, one offer
 * (a free one-page report), and an easy way out. Also the short Instagram / WhatsApp version and the report itself.
 */
export type DraftInput = {
  name: string;
  domain: string | null;
  sector: string;
  city: string;
  source: string;
  instagram: string;
  audit: Audit | null;
  reasons: string[];
};
export type Links = { site: string; booking?: string; whatsapp: string; optout: string };

const WA = "27796707038";

function sec(s: number | undefined): string {
  return s ? `${(s / 1000).toFixed(1).replace(/\.0$/, "")} seconds` : "";
}

/** One or two sentences about real problems, worst first. Empty when the check found nothing worth raising. */
export function findings(a: Audit | null, hasSite: boolean, max = 2): string[] {
  if (!hasSite || !a) return [];
  const out: string[] = [];
  if (!a.reachable) {
    // A 401/403/429 is usually a block on automated visits, not a dead site: never claim it's down.
    if (![401, 403, 429].includes(Number(a.status))) out.push(`the site didn't open when I tried it${a.error ? ` (${a.error})` : ""}`);
  } else {
    const free = freeBuilderHost(a.url);
    if (free) out.push(`it runs on a free builder address (${free}) rather than your own domain, which makes the business look smaller than it is`);
    if (a.https === false) out.push(`Chrome marks it "Not secure", because it doesn't use HTTPS`);
    if (typeof a.mobileScore === "number" && a.mobileScore < 50)
      out.push(`on a phone, Google's speed test gives it ${a.mobileScore} out of 100${a.lcpMs ? `, and the main content takes ${sec(a.lcpMs)} to show` : ""}`);
    if (a.viewport === false) out.push(`it isn't set up for phones, so visitors have to pinch and zoom to read it`);
    if (a.form === false && !(a.emails && a.emails.length)) out.push(`there's no enquiry form or email address on it, so the only way to reach you from the site is to phone`);
    if (a.copyrightYear && a.copyrightYear <= new Date().getFullYear() - 3) out.push(`the footer still says © ${a.copyrightYear}, which makes the business look quieter than it is`);
  }
  return out.slice(0, max);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function subjectFor(p: DraftInput): string {
  const a = p.audit;
  if (!p.domain) return `A website for ${p.name}`;
  if (a && !a.reachable) return `${p.domain} isn't opening`;
  if (a?.https === false) return `${p.domain} shows "Not secure"`;
  if (typeof a?.mobileScore === "number" && a.mobileScore < 50) return `${p.domain} on a phone`;
  return `A few things I noticed on ${p.domain}`;
}

export function emailFor(p: DraftInput, l: Links): { subject: string; text: string; html: string } {
  const hasSite = !!p.domain;
  const f = findings(p.audit, hasSite);
  const where = p.sector && p.city ? ` while looking at ${p.sector.toLowerCase()}s in ${p.city}` : p.city ? ` while looking at businesses in ${p.city}` : "";
  const lines: string[] = [];
  lines.push(`Hi ${p.name} team,`);
  lines.push("");
  if (hasSite) {
    lines.push(`I'm Caleb from NorthTech, a web studio in Johannesburg. I came across ${p.domain}${where} and ran a quick check on it.`);
    lines.push("");
    if (f.length === 1) lines.push(`${cap(f[0])}.`);
    else if (f.length > 1) lines.push(`Two things stood out. ${cap(f[0])}. And ${f[1]}.`);
    lines.push("");
    lines.push(`I've put the full check into a one-page report. Would you like me to send it? It's free and there's nothing to sign up for.`);
  } else {
    const found = p.instagram ? "your Instagram" : p.source === "manual" ? "your business" : "your listing";
    lines.push(`I'm Caleb from NorthTech, a web studio in Johannesburg. I came across ${found}${where}, but I couldn't find a website for ${p.name}.`);
    lines.push("");
    lines.push(`When someone searches Google for a ${p.sector ? p.sector.toLowerCase() : "business like yours"}${p.city ? ` in ${p.city}` : ""}, a listing on its own doesn't give them much to go on.`);
    lines.push("");
    lines.push(`Would you like me to send a few ideas for what a simple site for ${p.name} could look like? It's free and there's nothing to sign up for.`);
  }
  lines.push("");
  lines.push(`If it's easier to talk${l.booking ? `, here's a 15-minute slot: ${l.booking}` : ""}${l.booking ? ", or" : ","} WhatsApp me: ${l.whatsapp}`);
  lines.push("");
  lines.push("Caleb");
  lines.push(`NorthTech, Johannesburg · ${l.site} · 079 670 7038`);
  lines.push("");
  lines.push(`If you'd rather not hear from me, reply "stop" or use this link and I won't email you again: ${l.optout}`);
  const text = lines.join("\n");

  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const link = (u: string, label: string) => `<a href="${esc(u)}">${esc(label)}</a>`;
  const html = text
    .split("\n\n")
    .map((para) => {
      let h = esc(para).replace(/\n/g, "<br>");
      h = h.replace(esc(l.optout), link(l.optout, "stop these emails"));
      if (l.booking) h = h.replace(esc(l.booking), link(l.booking, "book a time"));
      h = h.replace(esc(l.whatsapp), link(l.whatsapp, "079 670 7038 on WhatsApp"));
      h = h.replace(esc(l.site), link(l.site, "northtech.africa"));
      return `<p style="margin:0 0 14px;font:15px/1.55 Arial,sans-serif;color:#1a1a1a">${h}</p>`;
    })
    .join("");
  return { subject: subjectFor(p), text, html };
}

/** The short Instagram / WhatsApp first message (sent by hand from the Desk). */
export function dmFor(p: DraftInput): string {
  const f = findings(p.audit, !!p.domain, 1);
  if (p.domain && f.length) return `Hi ${p.name}, Caleb from NorthTech here, a web studio in Joburg. I ran a quick check on ${p.domain}: ${f[0]}. I've put the full check into a free one-page report. Want me to send it over?`;
  if (p.domain) return `Hi ${p.name}, Caleb from NorthTech here, a web studio in Joburg. I ran a quick check on ${p.domain} and put what I found into a free one-page report. Want me to send it over?`;
  return `Hi ${p.name}, Caleb from NorthTech here, a web studio in Joburg. I couldn't find a website for ${p.name}, only this page. Want me to send a few free ideas for what a simple site could look like?`;
}

/** The report, sent once they ask for it: every reason from the check, in plain words, and the next step. */
export function reportFor(p: DraftInput, l: Links): { subject: string; text: string } {
  const a = p.audit;
  const lines = [`Hi ${p.name} team,`, "", `Thanks for coming back to me. Here's what the check found${p.domain ? ` on ${p.domain}` : ""}:`, ""];
  const facts = p.reasons.filter((r) => !/^(Target sector|In Gauteng|No email, phone)/.test(r));
  for (const r of facts.length ? facts : ["Nothing serious: the basics are in place."]) lines.push(`- ${r}`);
  if (a?.reachable && typeof a.mobileScore === "number") lines.push(`- Google speed test on a phone: ${a.mobileScore}/100${a.lcpMs ? `, main content in ${sec(a.lcpMs)}` : ""}`);
  lines.push("", "What I'd do first:");
  if (!p.domain) lines.push("- A simple, fast site with your services, area and an enquiry form that reaches you on WhatsApp and email");
  else {
    if (a?.https === false) lines.push("- Switch the site to HTTPS so browsers stop warning visitors");
    if (typeof a?.mobileScore === "number" && a.mobileScore < 80) lines.push("- Make it load fast on phones, where most of your visitors are");
    if (a?.form === false) lines.push("- Add an enquiry form that lands in your inbox and on WhatsApp");
    lines.push("- Make sure Google shows the right title and description for you");
    lines.push(
      "",
      "Or, if you'd rather start fresh, we can redesign the whole site: a new look that fits the business today, built fast for phones, with an enquiry form and Google set up properly from day one. You keep your domain, and the old site stays up until the new one is ready.",
    );
  }
  lines.push("", `Happy to walk you through ${p.domain ? "either option" : "it"}${l.booking ? ` in 15 minutes: ${l.booking}` : ""}. Or just reply here, or WhatsApp me on 079 670 7038.`, "", "Caleb", `NorthTech · ${l.site}`);
  return { subject: `Your site check${p.domain ? `: ${p.domain}` : ""}`, text: lines.join("\n") };
}

export function whatsappLink(text: string, to = WA): string {
  return `https://wa.me/${to.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}
