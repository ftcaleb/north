import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreProspect, SHORTLIST_AT } from "../lib/prospects/score.ts";

const contact = { email: true, phone: false, whatsapp: false, instagram: false };
const now = new Date("2026-12-12T10:00:00Z");

test("a slow, insecure, dated site in a target sector in Joburg is shortlisted", () => {
  const r = scoreProspect({
    audit: { checkedAt: "", url: "", reachable: true, https: false, mobileScore: 31, viewport: true, copyrightYear: 2021, form: true, title: "x", description: true },
    hasWebsite: true,
    sector: "estate agent",
    city: "Randburg",
    contact,
    signals: [],
    now,
  });
  assert.ok(r.score >= SHORTLIST_AT, `score ${r.score}`);
  assert.ok(r.reasons.some((x) => x.includes("31/100")));
  assert.ok(r.reasons.some((x) => x.includes("© 2021")));
});

test("a good, fast site scores low", () => {
  const r = scoreProspect({
    audit: { checkedAt: "", url: "", reachable: true, https: true, mobileScore: 92, viewport: true, copyrightYear: 2026, form: true, title: "x", description: true },
    hasWebsite: true,
    sector: "accounting",
    city: "Cape Town",
    contact,
    signals: [],
    now,
  });
  assert.equal(r.score, 0);
});

test("no website plus target sector and city is shortlisted", () => {
  const r = scoreProspect({ audit: null, hasWebsite: false, sector: "clinic", city: "Soweto", contact: { ...contact, email: false, phone: true }, signals: ["job_post"], now });
  assert.ok(r.score >= SHORTLIST_AT);
});

test("no way to reach them holds the score at 5", () => {
  const r = scoreProspect({ audit: null, hasWebsite: false, sector: "clinic", city: "Soweto", contact: { email: false, phone: false, whatsapp: false, instagram: false }, signals: ["tender"], now });
  assert.equal(r.score, 5);
});

test("score never passes 10", () => {
  const r = scoreProspect({
    audit: { checkedAt: "", url: "", reachable: true, https: false, mobileScore: 10, viewport: false, copyrightYear: 2015, form: false, emails: [], builder: "Wix" },
    hasWebsite: true,
    sector: "logistics",
    city: "Midrand",
    contact,
    signals: ["tender", "job_post"],
    now,
  });
  assert.equal(r.score, 10);
});

// 17 Dec 2026: the shortlist bar and the false-claim guards.
import { emailFor as _emailFor } from "../lib/prospects/draft.ts";
import { cleanEmail as _cleanEmail } from "../lib/prospects/clean.ts";
test("a no-website business in a target sector in Gauteng, with a phone, makes the shortlist", () => {
  const r = scoreProspect({ audit: null, hasWebsite: false, sector: "pre-school", city: "Centurion", contact: { email: false, phone: true, whatsapp: false, instagram: false }, signals: [] });
  assert.ok(r.score >= SHORTLIST_AT, `score ${r.score}`);
});
test("construction and law firms are target sectors; Springs is Gauteng", () => {
  const r = scoreProspect({ audit: null, hasWebsite: false, sector: "construction company", city: "Springs", contact: { email: true, phone: false, whatsapp: false, instagram: false }, signals: [] });
  assert.ok(r.reasons.some((x) => x.startsWith("Target sector")) && r.reasons.some((x) => x.startsWith("In Gauteng")));
  const l = scoreProspect({ audit: null, hasWebsite: false, sector: "law firm", city: "Pretoria", contact: { email: true, phone: false, whatsapp: false, instagram: false }, signals: [] });
  assert.ok(l.reasons.some((x) => x.startsWith("Target sector")));
});
test("a free builder address scores and is named", () => {
  const r = scoreProspect({ audit: { checkedAt: "", url: "https://littletoddlers.wixsite.com/home", reachable: true, https: true, viewport: true, form: true, title: "x", description: true, builder: "Wix" } as any, hasWebsite: true, sector: "pre-school", city: "Centurion", contact: { email: true, phone: true, whatsapp: false, instagram: false }, signals: [] });
  assert.ok(r.reasons.some((x) => x.includes("free builder address")));
  assert.ok(r.score >= SHORTLIST_AT, `score ${r.score}`);
});
test("a 403 is never claimed as a dead site", () => {
  const r = scoreProspect({ audit: { checkedAt: "", url: "https://x.yolasite.com", reachable: false, status: 403 } as any, hasWebsite: true, sector: "transport", city: "Pretoria", contact: { email: true, phone: false, whatsapp: false, instagram: false }, signals: [] });
  assert.ok(!r.reasons.some((x) => x.startsWith("Website doesn't open")));
  const e = _emailFor({ name: "X", domain: "x.yolasite.com", sector: "transport", city: "Pretoria", source: "search", instagram: "", audit: { checkedAt: "", url: "https://x.yolasite.com", reachable: false, status: 403 } as any, reasons: [] }, { site: "s", whatsapp: "w", optout: "o" });
  assert.ok(!/didn't open/.test(e.text));
});
test("host and builder addresses are never contact emails", () => {
  assert.equal(_cleanEmail("abuse@dorik.io"), "");
  assert.equal(_cleanEmail("support@wix.com"), "");
  assert.equal(_cleanEmail("info@busybodiesps.co.za"), "info@busybodiesps.co.za");
});
