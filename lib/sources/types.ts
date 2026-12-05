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

export function failed<T>(e: unknown, what: string): Source<T> {
  const msg = e instanceof Error ? e.message : String(e);
  // Never echo anything that looks like a token back to the page.
  const safe = msg.replace(/access_token=[^&\s]+/g, "access_token=…").replace(/[A-Za-z0-9_-]{60,}/g, "…").slice(0, 240);
  return { status: "error", data: null, updatedAt: Date.now(), note: `${what}: ${safe}` };
}
