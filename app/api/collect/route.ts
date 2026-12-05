import { NextRequest } from "next/server";
import { dbConfig, rest, sastDay } from "@/lib/db";
import { isBot, device, browser, refHost, clean, cleanPath } from "@/lib/classify";

/**
 * The collector. northtech.africa sends a small beacon here on every page view, a heartbeat every 30 s while the tab
 * is visible, and "brief" when an enquiry is sent. No cookies, and the IP address is never stored: it only feeds a
 * one-way hash with a salt that changes every day (so a visitor can be counted once per day, never followed).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OWN = ["northtech.africa"];

function allowedOrigins(): string[] {
  return (process.env.COLLECT_ORIGINS || "https://northtech.africa,https://www.northtech.africa")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function cors(origin: string | null): Record<string, string> {
  const ok = origin && allowedOrigins().includes(origin) ? origin : "";
  return ok
    ? { "Access-Control-Allow-Origin": ok, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", Vary: "Origin" }
    : { Vary: "Origin" };
}

export async function OPTIONS(req: NextRequest) {
  return new Response(null, { status: 204, headers: cors(req.headers.get("origin")) });
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function POST(req: NextRequest) {
  const headers = cors(req.headers.get("origin"));
  const origin = req.headers.get("origin");
  if (origin && !allowedOrigins().includes(origin)) return new Response(null, { status: 403, headers });
  if (!dbConfig()) return new Response(null, { status: 503, headers });

  const ua = req.headers.get("user-agent") || "";
  if (isBot(ua)) return new Response(null, { status: 204, headers });

  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse((await req.text()).slice(0, 4000));
  } catch {
    return new Response(null, { status: 400, headers });
  }
  const type = body.t === "hb" ? "hb" : body.t === "brief" ? "brief" : "pv";
  const now = Date.now();
  const day = sastDay(now);

  // The daily salt: made once per day (SAST), kept two days, never sent anywhere.
  let salt = "";
  try {
    const got = await (await rest(`salts?day=eq.${day}&select=salt`)).json();
    salt = got[0]?.salt || "";
    if (!salt) {
      await rest("salts?on_conflict=day", {
        method: "POST",
        prefer: "resolution=ignore-duplicates,return=minimal",
        body: JSON.stringify({ day, salt: crypto.randomUUID() + crypto.randomUUID() }),
      });
      salt = (await (await rest(`salts?day=eq.${day}&select=salt`)).json())[0]?.salt || "";
    }
  } catch {
    return new Response(null, { status: 503, headers });
  }
  const gpc = req.headers.get("sec-gpc") === "1";
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  const visitor = gpc || !salt ? "" : await sha256(`${salt}|${ip}|${ua}|northtech.africa`);

  const jobs: Promise<unknown>[] = [];
  if (visitor) {
    jobs.push(
      rest("live_visitors?on_conflict=visitor", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: JSON.stringify({ visitor, last_seen: new Date(now).toISOString() }),
      }),
    );
  }
  if (type !== "hb") {
    const ref = refHost(clean(body.r, 300), OWN);
    const src = clean(body.us, 40).toLowerCase();
    let city = "";
    try {
      city = decodeURIComponent(req.headers.get("x-vercel-ip-city") || "").slice(0, 60);
    } catch {
      city = "";
    }
    jobs.push(
      rest("events", {
        method: "POST",
        prefer: "return=minimal",
        body: JSON.stringify({
          type,
          path: cleanPath(body.p),
          // A source label: the UTM source when the link had one, else the referring site.
          source: src || ref || "direct",
          ref: ref || "",
          campaign: clean(body.uc, 80).toLowerCase(),
          medium: clean(body.um, 40).toLowerCase(),
          country: clean(req.headers.get("x-vercel-ip-country"), 2).toUpperCase() || "??",
          city,
          device: device(ua),
          browser: browser(ua),
          visitor,
        }),
      }),
    );
  }
  // About once in 200 calls, tidy old presence rows and salts.
  if (Math.random() < 0.005) jobs.push(rest("rpc/desk_cleanup", { method: "POST", body: "{}" }));
  try {
    await Promise.all(jobs);
  } catch {
    return new Response(null, { status: 503, headers });
  }
  return new Response(null, { status: 204, headers });
}
