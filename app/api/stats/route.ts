import { NextRequest } from "next/server";
import { getStats } from "@/lib/stats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Visit numbers for the Desk (the proxy only lets a signed-in session reach this). */
export async function GET(req: NextRequest) {
  const r = Number(req.nextUrl.searchParams.get("range") || 7);
  const range = [1, 7, 30, 90].includes(r) ? r : 7;
  const stats = await getStats(range);
  return Response.json(stats, { headers: { "cache-control": "no-store" } });
}
