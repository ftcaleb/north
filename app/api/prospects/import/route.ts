import { bearerIs } from "@/lib/prospects/auth";
import { addProspects, checkNext, rescoreAll } from "@/lib/prospects/store";
import type { ProspectInput, SignalKind } from "@/lib/prospects/types";
import { scrub } from "@/lib/sources/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const KINDS: SignalKind[] = ["site_check", "no_website", "tender", "job_post", "instagram", "comment", "manual", "search"];

/**
 * The nightly finder's door (Authorization: Bearer PROSPECTS_IMPORT_SECRET). Not behind the Desk login.
 *  {prospects:[{name, website?, email?, phone?, whatsapp?, instagram?, city?, sector?, source, source_url?, signal?}]}
 *  {action:"check"}   check the next 3 waiting businesses (the finder calls this until nothing is left)
 *  {action:"rescore"} re-score everyone not yet contacted from their stored checks (after a scoring change)
 */
export async function POST(req: Request) {
  if (!process.env.PROSPECTS_IMPORT_SECRET) return Response.json({ ok: false, error: "PROSPECTS_IMPORT_SECRET isn't set" }, { status: 503 });
  if (!bearerIs(req, "PROSPECTS_IMPORT_SECRET")) return Response.json({ ok: false, error: "not allowed" }, { status: 401 });
  let b: any;
  try {
    b = await req.json();
  } catch {
    return Response.json({ ok: false, error: "bad request" }, { status: 400 });
  }
  try {
    if (b.action === "check") return Response.json({ ok: true, ...(await checkNext(3)) });
    if (b.action === "rescore") return Response.json({ ok: true, ...(await rescoreAll()) });
    const list: ProspectInput[] = (Array.isArray(b.prospects) ? b.prospects : []).slice(0, 100).map((p: any) => ({
      name: String(p.name || ""),
      website: String(p.website || ""),
      email: String(p.email || ""),
      phone: String(p.phone || ""),
      whatsapp: String(p.whatsapp || ""),
      instagram: String(p.instagram || ""),
      city: String(p.city || ""),
      sector: String(p.sector || ""),
      source: String(p.source || "search"),
      source_url: String(p.source_url || ""),
      signal: p.signal && KINDS.includes(p.signal.kind) ? { kind: p.signal.kind, detail: String(p.signal.detail || ""), url: String(p.signal.url || "") } : { kind: "search" as const },
    }));
    return Response.json({ ok: true, ...(await addProspects(list)) });
  } catch (e) {
    return Response.json({ ok: false, error: scrub(e) });
  }
}
