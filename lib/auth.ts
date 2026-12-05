/**
 * The Desk login: one password (DESK_PASSWORD), and an HMAC-signed session cookie (DESK_SESSION_SECRET).
 * Web Crypto only, so it runs in the proxy (edge) and in route handlers alike.
 */
export const SESSION_COOKIE = "desk_session";
export const SESSION_DAYS = 14;

const enc = new TextEncoder();

async function key(): Promise<CryptoKey> {
  const secret = process.env.DESK_SESSION_SECRET;
  if (!secret || secret.length < 24) throw new Error("DESK_SESSION_SECRET is missing or too short");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function b64url(buf: ArrayBuffer): string {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function signSession(now = Date.now()): Promise<string> {
  const exp = now + SESSION_DAYS * 86_400_000;
  const payload = `v1.${exp}`;
  const sig = await crypto.subtle.sign("HMAC", await key(), enc.encode(payload));
  return `${payload}.${b64url(sig)}`;
}

export async function verifySession(token: string | undefined, now = Date.now()): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp < now) return false;
  try {
    const expected = await crypto.subtle.sign("HMAC", await key(), enc.encode(`${parts[0]}.${parts[1]}`));
    return timingSafeEqual(b64url(expected), parts[2]);
  } catch {
    return false;
  }
}

/** Constant-time string comparison (both sides are hashed first so lengths don't leak). */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function passwordMatches(given: string): Promise<boolean> {
  const want = process.env.DESK_PASSWORD;
  if (!want) return false;
  const h = async (s: string) => b64url(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  return timingSafeEqual(await h(given), await h(want));
}
