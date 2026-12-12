import { bearerIs } from "@/lib/prospects/auth";
import { sendDue } from "@/lib/prospects/sender";
import { scrub } from "@/lib/sources/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Vercel's weekday-morning cron (Authorization: Bearer CRON_SECRET): today's first emails, within every rule in sender.ts. */
export async function GET(req: Request) {
  if (!bearerIs(req, "CRON_SECRET", "PROSPECTS_IMPORT_SECRET")) return Response.json({ ok: false, error: "not allowed" }, { status: 401 });
  try {
    return Response.json({ ok: true, ...(await sendDue()) });
  } catch (e) {
    return Response.json({ ok: false, error: scrub(e) });
  }
}
