import { NextRequest, NextResponse } from "next/server";
import { passwordMatches, signSession, SESSION_COOKIE, SESSION_DAYS } from "@/lib/auth";
import { dbConfig, rest } from "@/lib/db";

export const runtime = "nodejs";

/** Password login, with a simple lock: 8 wrong tries from anywhere in 15 minutes pauses logins for 15 minutes. */
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const password = String(form.get("password") || "");
  const back = (q: string) => NextResponse.redirect(new URL(`/login?${q}`, req.url), 303);
  if (!process.env.DESK_PASSWORD || !process.env.DESK_SESSION_SECRET) return back("e=setup");
  const db = !!dbConfig();
  let fails = 0;
  if (db) {
    try {
      const row = (await (await rest(`desk_kv?key=eq.login_fails&expires=gt.${new Date().toISOString()}&select=n`)).json())[0];
      fails = Number(row?.n || 0);
    } catch {
      fails = 0;
    }
  }
  if (fails >= 8) return back("e=locked");
  if (!(await passwordMatches(password))) {
    if (db) {
      await rest("desk_kv?on_conflict=key", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: JSON.stringify({ key: "login_fails", n: fails + 1, expires: new Date(Date.now() + 15 * 60_000).toISOString() }),
      }).catch(() => undefined);
    }
    return back("e=wrong");
  }
  const res = NextResponse.redirect(new URL("/", req.url), 303);
  res.cookies.set(SESSION_COOKIE, await signSession(), {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  return res;
}
