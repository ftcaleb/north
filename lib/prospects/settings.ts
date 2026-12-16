import { rest } from "../db";

/** Desk-controlled switches, kept in Supabase (prospect_settings). Sending starts OFF. */
export type Sending = { mode: "off" | "test" | "on"; cap: number; pauseFrom: string; pauseUntil: string };
export type CommentDm = { auto: boolean; keyword: string };
export type CommentSeen = { ids: string[] };
const DEFAULTS = {
  sending: { mode: "off", cap: 5, pauseFrom: "2026-12-19", pauseUntil: "2027-01-04" } as Sending,
  comment_dm: { auto: false, keyword: "SITE" } as CommentDm,
  comment_seen: { ids: [] } as CommentSeen,
};
type Key = keyof typeof DEFAULTS;

export async function getSetting<K extends Key>(key: K): Promise<(typeof DEFAULTS)[K]> {
  try {
    const row = (await (await rest(`prospect_settings?key=eq.${key}&select=value`)).json())[0];
    return { ...DEFAULTS[key], ...(row?.value || {}) };
  } catch {
    return DEFAULTS[key];
  }
}

export async function setSetting<K extends Key>(key: K, value: (typeof DEFAULTS)[K]): Promise<void> {
  await rest("prospect_settings?on_conflict=key", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
  });
}
