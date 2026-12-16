import { NextRequest, NextResponse } from "next/server";
import { verifySession, SESSION_COOKIE } from "@/lib/auth";

/** Everything is private except the login page, the login call, the collector (which the public site calls) the TikTok callback, and the prospect routes for the finder, the crons and the Apps Script (they check their own secrets), the opt-out page, and Meta's webhook (signed). */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // The TikTok callback arrives from tiktok.com, so the strict login cookie isn't sent with it. It checks its own
  // one-time state cookie instead, which only /api/tiktok/connect (behind the login) hands out.
  if (pathname === "/login" || pathname.startsWith("/api/login") || pathname.startsWith("/api/collect") || pathname === "/api/tiktok/callback" || pathname === "/api/prospects/import" || pathname === "/api/prospects/scan" || pathname === "/api/prospects/send" || pathname === "/api/prospects/reply" || pathname === "/api/optout" || pathname === "/api/meta/webhook" || pathname === "/api/meta/poll" || pathname === "/robots.txt") {
    return NextResponse.next();
  }
  const ok = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) return new NextResponse(null, { status: 401 });
  return NextResponse.redirect(new URL("/login", req.url));
}

// Public files (the logo, icons, fonts) are not private: anything with a file extension outside /api skips the guard.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|mark.svg|.*\\.(?:svg|png|jpg|jpeg|webp|avif|ico|woff2?)$).*)"] };
