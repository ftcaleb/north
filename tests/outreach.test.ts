import { test } from "node:test";
import assert from "node:assert/strict";
import { replyIntent } from "../lib/prospects/intent.ts";
import { dmFor, emailFor, findings, subjectFor } from "../lib/prospects/draft.ts";

test("replies are sorted, and 'not interested' is a no", () => {
  assert.equal(replyIntent("Not interested, thanks"), "stop");
  assert.equal(replyIntent("Please remove me from your list"), "stop");
  assert.equal(replyIntent("STOP"), "stop");
  assert.equal(replyIntent("I am out of the office until 5 January"), "away");
  assert.equal(replyIntent("Maybe in the new year"), "later");
  assert.equal(replyIntent("Yes please send it"), "report");
  assert.equal(replyIntent("How much would a new site cost?"), "hot");
  assert.equal(replyIntent("Who is this?"), "hot");
});

const audit = { checkedAt: "", url: "https://x.co.za", reachable: true, https: false, mobileScore: 31, lcpMs: 6200, viewport: true, form: true, emails: ["info@x.co.za"], copyrightYear: 2020 };
const base = { name: "Sandton Academy", domain: "x.co.za", sector: "Training provider", city: "Sandton", source: "search", instagram: "", audit, reasons: ["No secure padlock"] };
const links = { site: "https://northtech.africa/?utm_campaign=p-abc", whatsapp: "https://wa.me/27796707038", optout: "https://desk/api/optout?t=1" };

test("the email names real findings and always has the way out", () => {
  const f = findings(audit, true);
  assert.equal(f.length, 2);
  assert.match(f[0], /Not secure/);
  assert.match(f[1], /31 out of 100/);
  const e = emailFor(base, links);
  assert.equal(e.subject, 'x.co.za shows "Not secure"');
  assert.match(e.text, /Two things stood out/);
  assert.match(e.text, /6\.2 seconds/);
  assert.match(e.text, /reply "stop"/);
  assert.match(e.html, /stop these emails/);
  assert.doesNotMatch(e.text, /undefined|null/);
  assert.doesNotMatch(e.text, /book a time|15-minute slot/); // no booking link set
});

test("no website: a different message, no made-up findings", () => {
  const p = { ...base, domain: null, audit: null, instagram: "sandtonacademy" };
  assert.equal(subjectFor(p), "A website for Sandton Academy");
  const e = emailFor(p, { ...links, booking: "https://cal/abc" });
  assert.match(e.text, /couldn't find a website/);
  assert.match(e.text, /15-minute slot: https:\/\/cal\/abc/);
  assert.match(dmFor(p), /couldn't find a website/);
});
