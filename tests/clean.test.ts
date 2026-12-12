import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanEmail, cleanInstagram, cleanPhone, cleanWebsite, domainOf, parseLine, pickEmails, pickPhones, pickWhatsApp } from "../lib/prospects/clean.ts";

test("websites are tidied and social or directory links have no domain", () => {
  assert.equal(cleanWebsite("example.co.za/"), "https://example.co.za");
  assert.equal(cleanWebsite("http://WWW.Example.co.za/about/?x=1#top"), "http://www.example.co.za/about");
  assert.equal(cleanWebsite("not a site"), "");
  assert.equal(cleanWebsite("@someone"), "");
  assert.equal(domainOf("https://www.example.co.za/about"), "example.co.za");
  assert.equal(domainOf("https://www.facebook.com/somebiz"), null);
  assert.equal(domainOf("https://www.yellowpages.co.za/biz/123"), null);
});

test("phones become +27, other numbers are dropped", () => {
  assert.equal(cleanPhone("079 670 7038"), "+27796707038");
  assert.equal(cleanPhone("+27 (11) 555-1234"), "+27115551234");
  assert.equal(cleanPhone("0027115551234"), "+27115551234");
  assert.equal(cleanPhone("12345"), "");
  assert.equal(cleanPhone("+1 212 555 0100"), "");
});

test("emails: images, examples and junk are dropped", () => {
  assert.equal(cleanEmail("mailto:Info@Biz.co.za?subject=hi"), "info@biz.co.za");
  assert.equal(cleanEmail("logo@2x.png"), "");
  assert.equal(cleanEmail("you@example.com"), "");
  assert.deepEqual(pickEmails("<a>jane@gmail.com</a> info@biz.co.za sales@biz.co.za", "biz.co.za").slice(0, 2), ["info@biz.co.za", "sales@biz.co.za"]);
});

test("instagram usernames from links and @handles", () => {
  assert.equal(cleanInstagram("https://www.instagram.com/North.Tech/"), "north.tech");
  assert.equal(cleanInstagram("@sandton_realty"), "sandton_realty");
  assert.equal(cleanInstagram("https://instagram.com/p/abc"), "");
});

test("tel: and WhatsApp links", () => {
  assert.deepEqual(pickPhones(`<a href="tel:011 555 1234">call</a>`), ["+27115551234"]);
  assert.equal(pickWhatsApp(`<a href="https://wa.me/27796707038">chat</a>`), "+27796707038");
});

test("pasted lines", () => {
  assert.deepEqual(parseLine("sandtonacademy.co.za"), { website: "https://sandtonacademy.co.za" });
  assert.deepEqual(parseLine("@fourways_dental"), { instagram: "fourways_dental" });
  assert.deepEqual(parseLine("Mo's Logistics, 011 555 1234, Midrand"), { name: "Mo's Logistics", phone: "+27115551234" });
  assert.equal(parseLine("   "), null);
});
