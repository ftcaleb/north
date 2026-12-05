/**
 * The visit store: Supabase (Postgres) through its REST API, with the service-role key. Server-only: the key never
 * reaches a browser. Tables and the desk_stats() function are in supabase/schema.sql.
 */
export function dbConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url: url.replace(/\/$/, ""), key } : null;
}

export async function rest(path: string, init: RequestInit & { prefer?: string } = {}): Promise<Response> {
  const cfg = dbConfig();
  if (!cfg) throw new Error("Supabase isn't connected (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)");
  const headers: Record<string, string> = {
    apikey: cfg.key,
    authorization: `Bearer ${cfg.key}`,
    "content-type": "application/json",
  };
  if (init.prefer) headers.prefer = init.prefer;
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) }, cache: "no-store" });
  if (!res.ok) {
    const text = (await res.text()).slice(0, 300);
    throw new Error(`Supabase ${res.status}: ${text}`);
  }
  return res;
}

export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const res = await rest(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
  return (await res.json()) as T;
}

/** The calendar day in Johannesburg (SAST, UTC+2), as YYYY-MM-DD. */
export function sastDay(ms = Date.now()): string {
  return new Date(ms + 2 * 3600_000).toISOString().slice(0, 10);
}
