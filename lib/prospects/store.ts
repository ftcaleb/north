import { rest, rpc } from "../db";
import { auditSite } from "./audit";
import { cleanEmail, cleanInstagram, cleanPhone, cleanWebsite, domainOf } from "./clean";
import { lookupInstagram } from "./instagram";
import { scoreProspect, SHORTLIST_AT } from "./score";
import type { Audit, ProspectInput, ProspectRow, ProspectStatus } from "./types";

/** Prospects in Supabase (supabase/prospects.sql), through the service-role REST helpers. Server only. */

const STATUSES: ProspectStatus[] = ["new", "checked", "shortlisted", "drafted", "sent", "replied", "meeting", "won", "later", "not_fit", "do_not_contact"];
export const isStatus = (s: string): s is ProspectStatus => (STATUSES as string[]).includes(s);

async function suppressed(values: string[]): Promise<boolean> {
  const v = values.filter(Boolean).map((x) => x.toLowerCase());
  if (!v.length) return false;
  const list = v.map((x) => `"${x.replace(/"/g, "")}"`).join(",");
  const rows = await (await rest(`suppression?value=in.(${encodeURIComponent(list)})&select=value&limit=1`)).json();
  return rows.length > 0;
}

export type AddResult = { added: number; duplicate: number; blocked: number; invalid: number };

/** Adds businesses, skipping ones already in the list and anything on the do-not-contact list. */
export async function addProspects(items: ProspectInput[]): Promise<AddResult> {
  const out: AddResult = { added: 0, duplicate: 0, blocked: 0, invalid: 0 };
  for (const it of items.slice(0, 200)) {
    const website = cleanWebsite(it.website);
    const domain = domainOf(website);
    const instagram = cleanInstagram(it.instagram);
    const email = cleanEmail(it.email);
    const phone = cleanPhone(it.phone);
    const whatsapp = cleanPhone(it.whatsapp);
    const name = (it.name || "").trim().slice(0, 160) || domain || (instagram ? `@${instagram}` : "");
    if (!name || (!domain && !instagram && !phone && !email && !it.name)) {
      out.invalid++;
      continue;
    }
    if (await suppressed([domain || "", email, phone, whatsapp, instagram])) {
      out.blocked++;
      continue;
    }
    const row = {
      name,
      domain,
      website: domain ? website : "",
      email,
      phone,
      whatsapp,
      instagram,
      city: (it.city || "").trim().slice(0, 80),
      sector: (it.sector || "").trim().slice(0, 80),
      source: (it.source || "manual").slice(0, 40),
      source_url: (it.source_url || (!domain ? website : "")).slice(0, 500),
    };
    try {
      const res = await rest("prospects", { method: "POST", prefer: "return=representation", body: JSON.stringify(row) });
      const [created] = await res.json();
      out.added++;
      if (it.signal && created?.id) {
        await rest("prospect_signals", {
          method: "POST",
          prefer: "return=minimal",
          body: JSON.stringify({ prospect_id: created.id, kind: it.signal.kind, detail: (it.signal.detail || "").slice(0, 500), url: (it.signal.url || "").slice(0, 500) }),
        });
      }
    } catch (e) {
      if (/409|duplicate|unique/i.test(String(e))) out.duplicate++;
      else throw e;
    }
  }
  return out;
}

const COLS = "id,name,domain,website,email,phone,whatsapp,instagram,city,sector,source,source_url,status,score,reasons,audit,checked_at,notes,created_at,heat,last_reply,replied_at,call_attempts,updated_at";

export type ProspectView = "shortlist" | "all" | "nosite" | "unchecked" | "hot" | "dms" | "contacted";

export async function listProspects(view: ProspectView, limit = 100): Promise<ProspectRow[]> {
  const q: Record<ProspectView, string> = {
    shortlist: "status=eq.shortlisted&order=score.desc,checked_at.desc",
    all: "status=not.in.(not_fit,do_not_contact)&order=created_at.desc",
    nosite: "domain=is.null&status=not.in.(not_fit,do_not_contact)&order=score.desc.nullslast",
    unchecked: "checked_at=is.null&order=created_at",
    hot: "heat=eq.hot&status=in.(replied,meeting)&order=replied_at.desc",
    // The daily DM queue: shortlisted, reachable on Instagram or WhatsApp, not contacted yet.
    dms: "status=eq.shortlisted&or=(instagram.neq.,whatsapp.neq.)&order=score.desc",
    contacted: "status=in.(sent,replied,meeting,won,later)&order=updated_at.desc",
  };
  return (await rest(`prospects?select=${COLS}&${q[view]}&limit=${limit}`)).json();
}

async function count(filter: string): Promise<number> {
  const res = await rest(`prospects?select=id&${filter}&limit=1`, { prefer: "count=exact" });
  return Number(res.headers.get("content-range")?.split("/")[1] || 0);
}

export async function prospectCounts(): Promise<{ total: number; checked: number; shortlisted: number; nosite: number; waiting: number }> {
  const [total, checked, shortlisted, nosite, waiting] = await Promise.all([
    count("status=not.in.(not_fit,do_not_contact)"),
    count("checked_at=not.is.null"),
    count("status=eq.shortlisted"),
    count("domain=is.null&status=not.in.(not_fit,do_not_contact)"),
    count("checked_at=is.null"),
  ]);
  return { total, checked, shortlisted, nosite, waiting };
}

export async function setStatus(id: number, status: ProspectStatus, notes?: string): Promise<void> {
  const body: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
  if (notes !== undefined) body.notes = notes.slice(0, 1000);
  await rest(`prospects?id=eq.${id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify(body) });
}

/** Checks one business: Instagram profile (if that's all we have), the website, contacts found, then the score. */
export async function checkProspect(p: ProspectRow): Promise<{ id: number; score: number; status: ProspectStatus }> {
  let website = p.website;
  let audit: Audit | null = null;
  const patch: Record<string, unknown> = {};
  let profile: Audit["instagramProfile"] | undefined;
  if (p.instagram) {
    const r = await lookupInstagram(p.instagram);
    if (!("error" in r)) {
      profile = r;
      if (!website && r.website) {
        const w = cleanWebsite(r.website);
        const d = domainOf(w);
        if (d) {
          website = w;
          patch.website = w;
          patch.domain = d;
        }
      }
      if (r.name && p.name.startsWith("@")) patch.name = r.name.slice(0, 160);
    }
  }
  if (website) audit = await auditSite(website);
  if (audit && profile) audit.instagramProfile = profile;
  if (!audit && profile) audit = { checkedAt: new Date().toISOString(), url: "", reachable: false, instagramProfile: profile };
  const email = p.email || audit?.emails?.[0] || "";
  const phone = p.phone || audit?.phones?.[0] || "";
  const whatsapp = p.whatsapp || audit?.whatsapp || "";
  const instagram = p.instagram || audit?.instagram || "";
  if (email !== p.email) patch.email = email;
  if (phone !== p.phone) patch.phone = phone;
  if (whatsapp !== p.whatsapp) patch.whatsapp = whatsapp;
  if (instagram !== p.instagram) patch.instagram = instagram;
  const signals: { kind: string }[] = await (await rest(`prospect_signals?prospect_id=eq.${p.id}&select=kind`)).json();
  const { score, reasons } = scoreProspect({
    audit: website ? audit : null,
    hasWebsite: !!website,
    sector: p.sector,
    city: p.city,
    contact: { email: !!email, phone: !!phone, whatsapp: !!whatsapp, instagram: !!instagram },
    signals: signals.map((s) => s.kind),
  });
  const status: ProspectStatus = p.status === "new" || p.status === "checked" || p.status === "shortlisted" ? (score >= SHORTLIST_AT ? "shortlisted" : "checked") : p.status;
  Object.assign(patch, { audit, score, reasons, status, checked_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  try {
    await rest(`prospects?id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify(patch) });
  } catch (e) {
    // The website the Instagram profile pointed to is already in the list as another prospect: keep this one without it.
    if (/409|duplicate|unique/i.test(String(e)) && patch.domain) {
      delete patch.domain;
      delete patch.website;
      patch.notes = `${p.notes ? `${p.notes} ` : ""}Same website as another prospect.`.slice(0, 1000);
      await rest(`prospects?id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify(patch) });
    } else throw e;
  }
  return { id: p.id, score, status };
}

/** Checks the next few unchecked businesses (oldest first). A few at a time keeps each call well inside 60 s. */
export async function checkNext(n = 3): Promise<{ checked: number; shortlisted: number; left: number }> {
  const rows = await listProspects("unchecked", n);
  const done = await Promise.allSettled(
    rows.map((r) =>
      checkProspect(r).catch(async (e) => {
        // A check that crashes is marked as checked with the reason, so it never blocks the queue.
        await rest(`prospects?id=eq.${r.id}`, {
          method: "PATCH",
          prefer: "return=minimal",
          body: JSON.stringify({ status: "checked", checked_at: new Date().toISOString(), notes: `Check failed: ${String(e).slice(0, 200)}` }),
        }).catch(() => undefined);
        throw e;
      }),
    ),
  );
  const ok = done.filter((d): d is PromiseFulfilledResult<{ id: number; score: number; status: ProspectStatus }> => d.status === "fulfilled").map((d) => d.value);
  if (Math.random() < 0.05) await rpc("prospects_cleanup").catch(() => undefined);
  return { checked: ok.length, shortlisted: ok.filter((x) => x.status === "shortlisted").length, left: Math.max(0, (await count("checked_at=is.null"))) };
}

/** Re-scores every business not yet contacted from its stored check (no new site visits), after the scoring rules
 *  change (17 Dec 2026), and drops contact emails the cleaner now refuses (e.g. a website host's abuse@ address). */
export async function rescoreAll(): Promise<{ rescored: number; shortlisted: number; emailsDropped: number }> {
  const rows: ProspectRow[] = await (await rest(`prospects?status=in.(checked,shortlisted)&checked_at=not.is.null&select=*&limit=1000`)).json();
  let shortlisted = 0;
  let emailsDropped = 0;
  for (const p of rows) {
    const email = cleanEmail(p.email);
    if (p.email && !email) emailsDropped++;
    const signals: { kind: string }[] = await (await rest(`prospect_signals?prospect_id=eq.${p.id}&select=kind`)).json();
    const { score, reasons } = scoreProspect({
      audit: p.website ? (p.audit as Audit | null) : null,
      hasWebsite: !!p.website,
      sector: p.sector,
      city: p.city,
      contact: { email: !!email, phone: !!p.phone, whatsapp: !!p.whatsapp, instagram: !!p.instagram },
      signals: signals.map((s) => s.kind),
    });
    const status: ProspectStatus = score >= SHORTLIST_AT ? "shortlisted" : "checked";
    if (status === "shortlisted") shortlisted++;
    await rest(`prospects?id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ email, score, reasons, status, updated_at: new Date().toISOString() }) });
  }
  return { rescored: rows.length, shortlisted, emailsDropped };
}
