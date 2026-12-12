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
