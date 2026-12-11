import { getMeta } from "@/lib/sources/meta";
import { getLeads } from "@/lib/sources/leads";
import { getSpeed } from "@/lib/sources/speed";
import { getSearch } from "@/lib/sources/search";
import { getThreads } from "@/lib/sources/threads";
import { getTikTok } from "@/lib/sources/tiktok";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The slower outside sources. Each one is cached on the server for its own interval (see lib/sources). */
export async function GET() {
  const [meta, threads, tiktok, leads, speed, search] = await Promise.all([getMeta(), getThreads(), getTikTok(), getLeads(), getSpeed(), getSearch()]);
  return Response.json({ meta, threads, tiktok, leads, speed, search }, { headers: { "cache-control": "no-store" } });
}
