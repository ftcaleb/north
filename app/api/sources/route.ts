import { getMeta } from "@/lib/sources/meta";
import { getLeads } from "@/lib/sources/leads";
import { getSpeed } from "@/lib/sources/speed";
import { getSearch } from "@/lib/sources/search";
import { getThreads } from "@/lib/sources/threads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The slower outside sources. Each one is cached on the server for its own interval (see lib/sources). */
export async function GET() {
  const [meta, threads, leads, speed, search] = await Promise.all([getMeta(), getThreads(), getLeads(), getSpeed(), getSearch()]);
  return Response.json({ meta, threads, leads, speed, search }, { headers: { "cache-control": "no-store" } });
}
