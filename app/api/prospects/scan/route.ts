import { bearerIs } from "@/lib/prospects/auth";
import { checkNext } from "@/lib/prospects/store";
import { scrub } from "@/lib/sources/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Vercel's daily cron (Authorization: Bearer CRON_SECRET) checks the next few waiting businesses. */
export async function GET(req: Request) {
  if (!bearerIs(req, "CRON_SECRET", "PROSPECTS_IMPORT_SECRET")) return Response.json({ ok: false, error: "not allowed" }, { status: 401 });
  try {
    return Response.json({ ok: true, ...(await checkNext(3)) });
  } catch (e) {
    return Response.json({ ok: false, error: scrub(e) });
  }
}
