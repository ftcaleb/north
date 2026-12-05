import { NextRequest, NextResponse } from "next/server";
import { verifySession, SESSION_COOKIE } from "@/lib/auth";

/** Everything is private except the login page, the login call and the collector (which the public site calls). */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/login" || pathname.startsWith("/api/login") || pathname.startsWith("/api/collect") || pathname === "/robots.txt") {
    return NextResponse.next();
  }
  const ok = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) return new NextResponse(null, { status: 401 });
  return NextResponse.redirect(new URL("/login", req.url));
}

// Public files (the logo, icons, fonts) are not private: anything with a file extension outside /api skips the guard.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|mark.svg|.*\\.(?:svg|png|jpg|jpeg|webp|avif|ico|woff2?)$).*)"] };
