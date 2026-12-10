/**
 * Suggested replies for the Desk inbox, written in Caleb's voice from what we know about NorthTech (no AI call, no
 * API key: the owner asked for ready-made drafts he can edit, 8 Dec 2026). The thread is sorted into a brief from the
 * website, a cold sales pitch, or anything else, and three drafts are filled in from what the email says.
 */
import type { ThreadDetail } from "./inbox";

export type Suggestion = { label: string; text: string };

const SIGN = "Caleb · NorthTech\ninfo@northtech.africa · 079 670 7038";

const PITCH = /\b(seo|geo|backlinks?|guest post|rank(ing)? (higher|on google)|first page of google|noticed an opportunity|improve your (website|online)|lead generation|outsourc|offshore|white[- ]label|we are an? (digital|marketing|web) agency|i (recently )?came across (your|http)|grow your business online|app development company|virtual assistant)/i;

function pick(text: string, label: string): string {
  const m = text.match(new RegExp(`${label}\\s*[:\\n]\\s*([^\\n]{2,120})`, "i"));
  return m ? m[1].trim() : "";
}

function nextWeekdays(n: number, from = new Date()): Date[] {
  const out: Date[] = [];
  const d = new Date(from);
  while (out.length < n) {
    d.setDate(d.getDate() + 1);
    const w = d.getDay();
    if (w !== 0 && w !== 6) out.push(new Date(d));
  }
  return out;
}
const day = (d: Date) => d.toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" });

export function classify(t: ThreadDetail): { kind: "brief" | "pitch" | "other"; first: string; org: string; needs: string } {
  const all = t.messages.map((m) => m.text).join("\n");
  const isBrief = /^\s*(re:\s*)?new brief via/i.test(t.subject);
  // "new brief via the NorthTech website: Arpit Mishra, DGTL Solution"
  const subj = t.subject.replace(/^.*?:\s*/, "");
  const [who = "", org = ""] = subj.split(/,\s*/);
  const other = [...t.messages].reverse().find((m) => !m.mine);
  const fromName = (other?.from || "").replace(/<.*>/, "").replace(/"/g, "").trim();
  const first = ((isBrief ? who : fromName).split(/\s+/)[0] || "there").replace(/[^\p{L}'-]/gu, "") || "there";
  const needs = pick(all, "what they need").toLowerCase();
  const briefText = (all.split(/the brief/i)[1] || all).slice(0, 2500);
  const kind = PITCH.test(isBrief ? briefText : all) ? "pitch" : isBrief ? "brief" : "other";
  return { kind, first: first.charAt(0).toUpperCase() + first.slice(1).toLowerCase(), org: isBrief ? org.trim() : "", needs };
}

export function suggestReplies(t: ThreadDetail, now = new Date()): Suggestion[] {
  const { kind, first, org, needs } = classify(t);
  const [d1, d2] = nextWeekdays(2, now);
  if (kind === "pitch") {
    return [
      {
        label: "Polite no",
        text: `hi ${first},\n\nthanks for reaching out. we handle SEO, and search in AI tools, in-house for northtech.africa and for our clients, so it isn't something we need right now.\n\nall the best,\n${SIGN}`,
      },
      {
        label: "Not now, keep on file",
        text: `hi ${first},\n\nthanks for the note. it isn't a priority for us at the moment, but if that changes I'll get in touch.\n\n${SIGN}`,
      },
      {
        label: "Send proof first",
        text: `hi ${first},\n\nthanks. if you have two or three South African case studies with before and after results, and your pricing, send them through and I'll have a look. no call for now.\n\n${SIGN}`,
      },
    ];
  }
  if (kind === "brief") {
    const forOrg = org && org.toLowerCase() !== first.toLowerCase() ? ` for ${org}` : "";
    const need = needs ? `, and ${needs} is exactly the kind of work we do` : "";
    return [
      {
        label: "Thanks + 15-min call",
        text: `hi ${first},\n\nthank you for the brief${forOrg}. I've read it properly${need}.\n\nthe quickest way to get this right is a 15-minute call. would ${day(d1)} at 10:00 or ${day(d2)} at 14:00 suit you? if not, send me a time that works and I'll make it work.\n\n${SIGN}`,
      },
      {
        label: "Three quick questions",
        text: `hi ${first},\n\nthanks for sending this through. so I can come back with a clear proposal, three quick questions:\n\n1. once it's live, what should a visitor or user be able to do?\n2. is there a date you need it by?\n3. is there a budget range we should work within?\n\na line on each is plenty.\n\n${SIGN}`,
      },
      {
        label: "Short: got it",
        text: `hi ${first},\n\ngot your brief, thank you. I'll come back to you by ${day(d1)} with next steps and a rough plan.\n\n${SIGN}`,
      },
    ];
  }
  return [
    {
      label: "Thanks, back soon",
      text: `hi ${first},\n\nthanks for this. I'll look into it and come back to you by ${day(d1)}.\n\n${SIGN}`,
    },
    {
      label: "Quick call",
      text: `hi ${first},\n\nthanks for getting in touch. easier to talk it through: would ${day(d1)} at 10:00 or ${day(d2)} at 14:00 work for a 15-minute call?\n\n${SIGN}`,
    },
    {
      label: "One question",
      text: `hi ${first},\n\nthanks. before I come back to you properly, what's the main thing you'd like NorthTech to help with?\n\n${SIGN}`,
    },
  ];
}

/*
 * Suggested replies to public comments on Instagram, Facebook and Threads (10 Dec 2026). Same idea as the inbox: no AI
 * call, short drafts in Caleb's voice that the owner edits before anything is posted. They only use facts we know
 * (the site, the inbox, the number) and never promise prices, dates or results. Threads allows 500 characters, so
 * every draft stays well under that.
 */
export type CommentIntent = "price" | "lead" | "question" | "compliment" | "other";
type CommentIn = { platform: "instagram" | "facebook" | "threads"; who: string; text: string };

const PRICE = /\b(price|prices|pricing|cost|costs|how much|rates?|quote|budget|fees?|charge|afford|cheap|expensive)\b|\bR\s?\d/i;
const LEAD = /\b(i need|we need|need (a|an|someone)|looking for|can you (build|make|help|do)|could you (build|make|help)|interested|dm me|inbox me|contact (me|you)|website for|app for|hire|work with you|get in touch|how do i (start|get)|available)\b/i;
const QUESTION = /\?|^\s*(who|what|how|when|where|why|which|can|could|do|does|did|is|are|will|would)\b/i;
const PRAISE = /\b(love|loved|great|nice|amazing|awesome|fire|cool|beautiful|well done|congrats|congratulations|sharp|lekker|clean|dope|brilliant|insane|wow|good stuff|keep it up|proud|impressive)\b|[🔥👏🙌💯❤️😍👌💪✨]/iu;

export function commentIntent(text: string): CommentIntent {
  if (PRICE.test(text)) return "price";
  if (LEAD.test(text)) return "lead";
  if (QUESTION.test(text)) return "question";
  if (PRAISE.test(text) || !/\p{L}/u.test(text)) return "compliment";
  return "other";
}

export function suggestCommentReplies(c: CommentIn): Suggestion[] {
  // Instagram and Threads: start with the @handle so they're notified; Facebook: their first name.
  const first = c.who.split(/\s+/)[0].replace(/[^\p{L}'-]/gu, "");
  const hi = c.platform === "facebook" ? (first && first !== "someone" ? `${first}, ` : "") : c.who && c.who !== "someone" ? `@${c.who} ` : "";
  const sign = "– Caleb";
  const intent = commentIntent(c.text);
  const t = (s: string) => `${hi}${s}`.trim();
  if (intent === "price") {
    return [
      { label: "Depends on scope, DM", text: t(`thanks for asking! it depends on what you need, so we quote per project. send us a DM with a few lines about it and I'll come back to you with a proper number. ${sign}`) },
      { label: "Email for a quote", text: t(`good question. every project is a bit different, so we quote once we know what you need. drop us a mail at info@northtech.africa and we'll take it from there. ${sign}`) },
      { label: "Brief on the site", text: t(`thanks! the quickest way to get a price is the brief form on northtech.africa. a few lines is plenty, and we'll come back to you. ${sign}`) },
    ];
  }
  if (intent === "lead") {
    return [
      { label: "Let's chat, DM", text: t(`sounds good, we'd love to help. send us a DM with a bit more about what you have in mind and we'll take it from there. ${sign}`) },
      { label: "Email / phone", text: t(`thanks for reaching out! mail us at info@northtech.africa or call 079 670 7038 and we'll set up a quick chat. ${sign}`) },
      { label: "Brief on the site", text: t(`happy to help! pop a short brief through northtech.africa and we'll get back to you soon. ${sign}`) },
    ];
  }
  if (intent === "question") {
    return [
      { label: "Answer in DM", text: t(`good question! send us a DM and I'll answer properly there. ${sign}`) },
      { label: "Let me check", text: t(`thanks for asking. let me check and come back to you here. ${sign}`) },
      { label: "Email us", text: t(`good one. drop us a mail at info@northtech.africa and I'll give you a proper answer. ${sign}`) },
    ];
  }
  if (intent === "compliment") {
    return [
      { label: "Thank you", text: t(`thank you, really appreciate it! 🙏`) },
      { label: "Thanks + more coming", text: t(`thanks so much! more coming soon, so keep an eye out. ${sign}`) },
      { label: "Thanks, glad you liked it", text: t(`appreciate you taking the time. glad you liked it! ${sign}`) },
    ];
  }
  return [
    { label: "Thanks for the comment", text: t(`thanks for the comment! ${sign}`) },
    { label: "Tell us more", text: t(`thanks! tell us a bit more? send us a DM anytime. ${sign}`) },
    { label: "Appreciate it", text: t(`appreciate you stopping by. ${sign}`) },
  ];
}
