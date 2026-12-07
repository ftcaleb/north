// Switched off 8 Dec 2026 (owner: no Anthropic API key yet). The Desk's suggested replies are built in (lib/replies.ts).
// To bring AI drafts back later: restore this route from git history (commit e9dad70) and add ANTHROPIC_API_KEY in Vercel.
export async function POST() {
  return Response.json({ ok: false, error: "AI suggestions are switched off; the Desk uses built-in drafts." }, { status: 410 });
}
