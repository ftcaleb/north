import { getComments } from "@/lib/comments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET: recent comments on our Instagram, Facebook and Threads posts (?fresh=1 skips the 3-minute cache). */
export async function GET(req: Request) {
  const fresh = new URL(req.url).searchParams.get("fresh") === "1";
  try {
    const data = await getComments(fresh);
    return Response.json({ ok: true, ...data }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, error: "couldn't load the comments" }, { status: 502 });
  }
}
