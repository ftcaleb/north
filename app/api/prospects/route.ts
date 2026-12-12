import { deskCaller } from "@/lib/prospects/auth";
import { parseLine } from "@/lib/prospects/clean";
import { addProspects, checkNext, isStatus, listProspects, prospectCounts, setStatus, type ProspectView } from "@/lib/prospects/store";
import { scrub } from "@/lib/sources/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const VIEWS: ProspectView[] = ["shortlist", "all", "nosite"];

/** GET ?view=shortlist|all|nosite: the Prospects card's list and counts. */
export async function GET(req: Request) {
  const denied = await deskCaller(req, false);
  if (denied) return Response.json({ ok: false, error: denied }, { status: 401 });
  const v = new URL(req.url).searchParams.get("view") as ProspectView;
  const view = VIEWS.includes(v) ? v : "shortlist";
  try {
    const [counts, rows] = await Promise.all([prospectCounts(), listProspects(view)]);
    return Response.json({ ok: true, counts, rows }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const msg = scrub(e);
    return Response.json({ ok: false, error: /relation|does not exist|42P01/.test(msg) ? "Run supabase/prospects.sql in Supabase first." : msg });
  }
}

/**
 * POST from the Desk only:
 *  {action:"add", text, sector?, city?}   one website, @username or "Name, phone" per line
 *  {action:"status", id, status}          e.g. not_fit, later, shortlisted
 *  {action:"check"}                       check the next 3 waiting businesses now
 */
export async function POST(req: Request) {
  const denied = await deskCaller(req, true);
  if (denied) return Response.json({ ok: false, error: denied }, { status: denied === "wrong origin" ? 403 : 401 });
  let b: any;
  try {
    b = await req.json();
  } catch {
    return Response.json({ ok: false, error: "bad request" }, { status: 400 });
  }
  try {
    if (b.action === "add") {
      const lines = String(b.text || "").split(/\r?\n/).slice(0, 200);
      const items = lines.map(parseLine).filter(Boolean).map((x) => ({ ...x!, sector: String(b.sector || ""), city: String(b.city || ""), source: "manual", signal: { kind: "manual" as const } }));
      return Response.json({ ok: true, ...(await addProspects(items)) });
    }
    if (b.action === "status") {
      const id = Number(b.id);
      if (!Number.isInteger(id) || !isStatus(String(b.status))) return Response.json({ ok: false, error: "bad request" }, { status: 400 });
      await setStatus(id, b.status);
      return Response.json({ ok: true });
    }
    if (b.action === "check") return Response.json({ ok: true, ...(await checkNext(3)) });
    return Response.json({ ok: false, error: "unknown action" }, { status: 400 });
  } catch (e) {
    return Response.json({ ok: false, error: scrub(e) });
  }
}
