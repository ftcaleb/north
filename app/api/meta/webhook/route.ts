import { handleMetaEvent, verifySignature } from "@/lib/prospects/meta-webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Meta's subscription check: echoes hub.challenge when the verify token matches META_VERIFY_TOKEN. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const want = process.env.META_VERIFY_TOKEN || "";
  if (q.get("hub.mode") === "subscribe" && want && q.get("hub.verify_token") === want) return new Response(q.get("hub.challenge") || "", { status: 200 });
  return new Response("forbidden", { status: 403 });
}

/** Meta's events, signed with the app secret (X-Hub-Signature-256). Anything unsigned is ignored. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!(await verifySignature(raw, req.headers.get("x-hub-signature-256")))) return new Response("bad signature", { status: 401 });
  try {
    await handleMetaEvent(JSON.parse(raw));
  } catch {
    // Meta retries on errors; a bad event is dropped rather than retried forever.
  }
  return new Response("ok");
}
