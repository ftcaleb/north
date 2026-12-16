import { bearerIs } from "@/lib/prospects/auth";
import { pollComments } from "@/lib/prospects/meta-webhook";
import { scrub } from "@/lib/sources/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Every 10 minutes from the lead sheet's Apps Script (Bearer PROSPECTS_IMPORT_SECRET): looks for SITE comments on our
 *  posts from the last 7 days and handles each one once. Works without Meta's webhook review. */
export async function GET(req: Request) {
  if (!bearerIs(req, "PROSPECTS_IMPORT_SECRET", "CRON_SECRET")) return Response.json({ ok: false, error: "not allowed" }, { status: 401 });
  try {
    return Response.json({ ok: true, ...(await pollComments()) });
  } catch (e) {
    return Response.json({ ok: false, error: scrub(e) });
  }
}
