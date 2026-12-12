import { rest } from "@/lib/db";
import { optoutValid } from "@/lib/prospects/links";
import { suppress } from "@/lib/prospects/sender";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The "stop these emails" link in every first email. Public (no login). Opening the link only shows a confirm button,
 * because mail scanners open links on their own; pressing it puts the address and the whole domain on the
 * do-not-contact list for good.
 */
const page = (body: string) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>NorthTech</title><style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#121316;color:#edeef0;font:16px/1.5 system-ui,sans-serif}main{max-width:420px;padding:32px 20px}button{font:inherit;padding:12px 20px;border-radius:999px;border:0;background:#edeef0;color:#0e0f12;cursor:pointer}p{color:#a9acb2}</style></head><body><main>${body}</main></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );

export async function GET(req: Request) {
  const u = new URL(req.url);
  const m = u.searchParams.get("m") || "";
  const t = u.searchParams.get("t") || "";
  if (!(await optoutValid(m, t))) return page("<h1>This link doesn't work</h1><p>Reply &ldquo;stop&rdquo; to the email instead and we won't contact you again.</p>");
  return page(
    `<h1>Stop emails from NorthTech?</h1><p>We'll take your address off our list for good.</p><form method="post"><input type="hidden" name="m" value="${m}"><input type="hidden" name="t" value="${t}"><button type="submit">Yes, stop them</button></form>`,
  );
}

export async function POST(req: Request) {
  const f = await req.formData();
  const m = String(f.get("m") || "");
  const t = String(f.get("t") || "");
  if (!(await optoutValid(m, t))) return page("<h1>This link doesn't work</h1><p>Reply &ldquo;stop&rdquo; to the email instead.</p>");
  const msg = (await (await rest(`prospect_messages?id=eq.${m}&select=prospect_id`)).json())[0];
  if (msg) {
    const p = (await (await rest(`prospects?id=eq.${msg.prospect_id}&select=id,email,domain,instagram,phone`)).json())[0];
    if (p) {
      await suppress(
        [
          { value: p.email, kind: "email" },
          { value: p.domain || "", kind: "domain" },
          { value: p.instagram, kind: "instagram" },
          { value: p.phone, kind: "phone" },
        ],
        "opt-out link",
      );
      await rest(`prospects?id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ status: "do_not_contact", heat: "out", updated_at: new Date().toISOString() }) });
    }
  }
  return page("<h1>Done</h1><p>You won't get any more emails from NorthTech.</p>");
}
