import { NextRequest } from "next/server";
import { getVercel } from "@/lib/sources/vercel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Vercel Web Analytics for the Desk's chosen range (1, 7, 30 or 90 days). Behind the Desk password (proxy.ts). */
export async function GET(req: NextRequest) {
  const range = Number(req.nextUrl.searchParams.get("range")) || 7;
  return Response.json(await getVercel(range), { headers: { "cache-control": "no-store" } });
}
