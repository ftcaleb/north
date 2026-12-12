/** Links put in every message: the tracked site link, the booking page, WhatsApp, and a signed opt-out link. */
import { whatsappLink } from "./draft";
import type { Links } from "./draft";

export const DESK_URL = (process.env.DESK_URL || "https://north-murex.vercel.app").replace(/\/+$/, "");

function b64url(buf: ArrayBuffer): string {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(text: string): Promise<string> {
  const secret = process.env.DESK_SESSION_SECRET || "";
  if (secret.length < 24) throw new Error("DESK_SESSION_SECRET is missing");
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(`optout:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text))).slice(0, 24);
}

/** The opt-out link names a message, signed so nobody can opt someone else out by guessing numbers. */
export async function optoutUrl(messageId: number): Promise<string> {
  return `${DESK_URL}/api/optout?m=${messageId}&t=${await hmac(String(messageId))}`;
}

export async function optoutValid(messageId: string, token: string): Promise<boolean> {
  if (!/^\d+$/.test(messageId) || !token) return false;
  const want = await hmac(messageId);
  if (want.length !== token.length) return false;
  let d = 0;
  for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ token.charCodeAt(i);
  return d === 0;
}

export function siteLink(trackKey: string, medium: "email" | "dm" = "email"): string {
  return `https://northtech.africa/?utm_source=outreach&utm_medium=${medium}&utm_campaign=p-${trackKey}`;
}

export async function linksFor(messageId: number, trackKey: string, about: string): Promise<Links> {
  return {
    site: siteLink(trackKey),
    booking: process.env.BOOKING_URL || undefined,
    whatsapp: whatsappLink(`Hi Caleb, about ${about}`),
    optout: await optoutUrl(messageId),
  };
}

export function newKey(): string {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return [...a].map((b) => (b % 36).toString(36)).join("");
}
