export type SourceStatus = "live" | "needs-setup" | "error";

export type Source<T> = {
  status: SourceStatus;
  data: T | null;
  updatedAt: number;
  /** Plain words for the owner: what's wrong, or what to do to connect it. Never a secret. */
  note?: string;
};

export function needsSetup<T>(note: string): Source<T> {
  return { status: "needs-setup", data: null, updatedAt: Date.now(), note };
}

/** Error text with anything that looks like a token taken out (paging URLs and some Meta errors carry it). */
export function scrub(e: unknown, max = 240): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg
    .replace(/https?:\/\/\S*access_token=\S*/g, "(link)")
    .replace(/access_token=[^&\s]+/g, "access_token=…")
    .replace(/[A-Za-z0-9_|-]{60,}/g, "…")
    .slice(0, max);
}

export function failed<T>(e: unknown, what: string): Source<T> {
  // Never echo anything that looks like a token back to the page.
  return { status: "error", data: null, updatedAt: Date.now(), note: `${what}: ${scrub(e)}` };
}
