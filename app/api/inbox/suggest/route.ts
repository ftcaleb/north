import { callScript, type ThreadDetail } from "@/lib/inbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST {id}: three suggested replies for one inbox thread, written by Claude (Anthropic API, ANTHROPIC_API_KEY in Vercel).
 * Nothing is sent: the Desk only puts the chosen draft in the reply box.
 */
const MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";

const SYSTEM = `You draft email replies for Caleb, founder of NorthTech (North Tech Africa), a Johannesburg studio that builds websites, AI automations and custom software. Write the way he writes: short, warm, plain South African business English, lowercase-friendly but correct, no hype, no exclamation marks, no em dashes.
Rules:
- Never promise prices, dates, results or anything not in the thread. Offer a short call or ask one clear question instead.
- If the email is a new project brief from the website, thank them by first name, reflect one specific detail from their brief, and propose the next step (a 15-minute call this week, or 2-3 questions about scope, timeline and budget).
- If it is a sales pitch or cold outreach to NorthTech, the drafts politely decline or say not right now.
- If it is a client or partner, answer what they asked; if something is unknown, say Caleb will confirm.
- Sign off "Caleb · NorthTech".
Return ONLY JSON: {"suggestions":[{"label":"2-4 word label","text":"the full reply"}, ...]} with exactly 3 different options (e.g. warm + call, questions, short).`;

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return Response.json({ ok: false, error: "wrong origin" }, { status: 403 });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return Response.json({ ok: false, error: "Add ANTHROPIC_API_KEY in Vercel > north > Settings > Environment Variables, then redeploy." });
  let id = "";
  try {
    id = String((await req.json()).id || "");
  } catch {
    return Response.json({ ok: false, error: "bad request" }, { status: 400 });
  }
  if (!id) return Response.json({ ok: false, error: "no thread" }, { status: 400 });
  try {
    const r = await callScript<{ thread: ThreadDetail | null }>("thread", { id });
    if (!r.thread) return Response.json({ ok: false, error: "thread not found" }, { status: 404 });
    const convo = r.thread.messages
      .map((m) => `${m.mine ? "CALEB / NORTHTECH" : "THEM"} (${m.replyTo || m.from}, ${m.date}):\n${m.text.slice(0, 3000)}`)
      .join("\n\n---\n\n");
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1200,
        system: SYSTEM,
        messages: [{ role: "user", content: `Subject: ${r.thread.subject}\n\n${convo}\n\nDraft the 3 replies now.` }],
      }),
      cache: "no-store",
    });
    const j = await res.json();
    if (!res.ok) return Response.json({ ok: false, error: j?.error?.message || `Anthropic API ${res.status}` }, { status: 502 });
    const text: string = (j.content || []).map((c: { text?: string }) => c.text || "").join("");
    const m = text.match(/\{[\s\S]*\}/);
    const parsed = m ? JSON.parse(m[0]) : null;
    const suggestions = Array.isArray(parsed?.suggestions)
      ? parsed.suggestions.filter((x: any) => x && typeof x.text === "string").slice(0, 3)
      : [];
    if (!suggestions.length) return Response.json({ ok: false, error: "no suggestions came back" }, { status: 502 });
    return Response.json({ ok: true, suggestions });
  } catch (e) {
    return Response.json({ ok: false, error: String((e as Error).message || e) }, { status: 502 });
  }
}
