"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Stats } from "@/lib/stats";
import type { Source } from "@/lib/sources/types";
import type { MetaData } from "@/lib/sources/meta";
import type { Lead } from "@/lib/sources/leads";
import { ago, countryName, socialKey, SocialIcon } from "./bits";
import s from "./notify.module.css";

/**
 * The bell and the pop-ups. Updates are worked out in the browser from what the Desk already loads:
 * a new visitor arriving, an enquiry sent on the site, a new lead in the sheet, a new Instagram or Facebook post,
 * and a connection going down or coming back. What has been read is remembered in this browser only.
 * Pop-ups show only for things that happen while the Desk is open; the bell keeps the last 60.
 * With desktop alerts on, the same updates also reach the computer's notification area while the tab is in the background.
 */

type Kind = "visitor" | "enquiry" | "lead" | "post" | "connection";
export type Update = { id: string; kind: Kind; at: number; title: string; body: string; important?: boolean; src?: string };
type Sources = { meta?: Source<MetaData>; leads?: Source<Lead[]>; speed?: Source<unknown>; search?: Source<unknown> };

const KEY = "nt-desk-notify-v1";
const MAX = 60;
type Saved = { items: Update[]; readUntil: number; statuses: Record<string, string>; started: boolean; desktop: boolean };
const empty: Saved = { items: [], readUntil: 0, statuses: {}, started: false, desktop: false };

function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty, ...JSON.parse(raw) } : { ...empty };
  } catch {
    return { ...empty };
  }
}
function save(v: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* private window: the bell still works for this visit */
  }
}

const SRC: Record<string, string> = { direct: "direct / apps", google: "Google search", facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn", x: "X", tiktok: "TikTok" };
const srcLabel = (k: string) => SRC[k] || k || "direct / apps";
const NAMES: Record<string, string> = { meta: "Instagram & Facebook", leads: "Lead sheet", speed: "PageSpeed", search: "Google Search Console" };

/** Everything that counts as an update in the data the Desk has right now. */
function derive(stats: Stats | null, sources: Sources | null): Update[] {
  const out: Update[] = [];
  if (stats?.ok) {
    const firstSeen = new Map<string, (typeof stats.feed)[number]>();
    for (const e of stats.feed) {
      if (e.t === "brief") {
        out.push({
          id: `brief-${e.at}-${e.v}`,
          kind: "enquiry",
          at: e.at,
          important: true,
          title: "Enquiry sent on the site",
          body: [e.camp && `from ${e.camp}`, srcLabel(e.source), e.city || countryName(e.country)].filter(Boolean).join(" · "),
        });
      } else {
        // The feed is newest first, so the last one kept is where this visitor came in.
        const key = e.v || `${e.at}`;
        firstSeen.set(key, e);
      }
    }
    for (const [key, e] of firstSeen) {
      out.push({
        id: `visit-${key}-${new Date(e.at).toISOString().slice(0, 10)}`,
        kind: "visitor",
        at: e.at,
        src: e.source,
        title: `New visitor on ${e.path}`,
        body: [srcLabel(e.source), e.camp, e.city || countryName(e.country), e.dev].filter(Boolean).join(" · "),
      });
    }
  }
  for (const l of sources?.leads?.data || []) {
    const at = Date.parse(l.received.replace(" ", "T")) || 0;
    out.push({
      id: `lead-${l.ref || l.received}`,
      kind: "lead",
      at,
      important: true,
      title: `New lead: ${l.organisation || l.initials || "someone"}`,
      body: [l.need, l.budget, l.campaign || l.source].filter(Boolean).join(" · ") || "in the lead sheet",
    });
  }
  for (const p of sources?.meta?.data?.posts || []) {
    out.push({
      id: `post-${p.platform}-${p.id}`,
      kind: "post",
      at: Date.parse(p.at) || 0,
      src: p.platform,
      title: `New ${p.platform === "instagram" ? "Instagram" : "Facebook"} post is up`,
      body: p.caption.split("\n")[0].slice(0, 90) || "(no caption)",
    });
  }
  return out;
}

const ICON: Record<Kind, string> = { visitor: "●", enquiry: "✉", lead: "★", post: "▶", connection: "⚡" };

function Icon({ u }: { u: Update }) {
  if (u.src && socialKey(u.src)) return <SocialIcon k={u.src} size={26} />;
  return (
    <span className={`${s.icon} ${s[u.kind]}`} aria-hidden>
      {ICON[u.kind]}
    </span>
  );
}

export function Notify({ stats, sources }: { stats: Stats | null; sources: Sources | null }) {
  const [state, setState] = useState<Saved>(empty);
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<Update[]>([]);
  const [now, setNow] = useState(Date.now());
  const ready = useRef(false);
  const current = useRef<Saved>(empty);
  const known = useRef<Set<string>>(new Set());
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const v = load();
    v.items.forEach((i) => known.current.add(i.id));
    current.current = v;
    setState(v);
    ready.current = true;
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const pop = useCallback((fresh: Update[], desktop: boolean) => {
    if (!fresh.length) return;
    setToasts((t) => [...fresh.slice(0, 3), ...t].slice(0, 4));
    for (const u of fresh) setTimeout(() => setToasts((t) => t.filter((x) => x.id !== u.id)), u.important ? 14_000 : 7_000);
    if (desktop && typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState !== "visible") {
      for (const u of fresh.slice(0, 3)) {
        try {
          new Notification(u.title, { body: u.body, icon: "/mark.svg", tag: u.id });
        } catch {
          /* some browsers only allow this from a service worker */
        }
      }
    }
  }, []);

  // Merge what the data shows now into the saved list; pop up what is new since the Desk opened.
  const commit = (n: Saved) => {
    current.current = n;
    save(n);
    setState(n);
  };
  useEffect(() => {
    if (!ready.current || (!stats && !sources)) return;
    const prev = current.current;
    const statuses = { ...prev.statuses };
    const fresh: Update[] = [];
    const add = (u: Update) => {
      if (known.current.has(u.id)) return;
      known.current.add(u.id);
      fresh.push(u);
    };
    derive(stats, sources).forEach(add);

    // Connections going down or coming back.
    for (const k of Object.keys(NAMES)) {
      const st = (sources as Record<string, Source<unknown> | undefined> | null)?.[k]?.status;
      if (!st) continue;
      const before = prev.statuses[k];
      if (before && before !== st && (st === "error" || before === "error")) {
        add({
          id: `conn-${k}-${st}-${Date.now()}`,
          kind: "connection",
          at: Date.now(),
          important: st === "error",
          title: st === "error" ? `${NAMES[k]} stopped working` : `${NAMES[k]} is back`,
          body: st === "error" ? "open the connections card for the reason" : "numbers are flowing again",
        });
      }
      statuses[k] = st;
    }

    const statusChanged = JSON.stringify(statuses) !== JSON.stringify(prev.statuses);
    if (!fresh.length) {
      if (statusChanged) commit({ ...prev, statuses });
      return;
    }
    const next: Saved = { ...prev, statuses, items: [...fresh, ...prev.items].sort((a, b) => b.at - a.at).slice(0, MAX) };
    if (!prev.started) {
      // First time this browser opens the Desk: keep history in the bell, all read, no pop-ups.
      next.started = true;
      next.readUntil = Date.now();
    } else {
      // Only things that happened recently pop up (not a post from last week found on a slow refresh).
      pop(fresh.filter((u) => Date.now() - u.at < 30 * 60_000).sort((a, b) => b.at - a.at), prev.desktop);
    }
    commit(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, sources, pop]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !panel.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const unread = state.items.filter((i) => i.at > state.readUntil).length;

  useEffect(() => {
    document.title = unread ? `(${unread}) north desk` : "north desk";
  }, [unread]);

  const toggle = () => {
    setOpen((o) => !o);
  };
  const markRead = () => commit({ ...current.current, readUntil: Date.now() });

  const desktopOn = async () => {
    if (typeof Notification === "undefined") return;
    let perm = Notification.permission;
    if (perm === "default") perm = await Notification.requestPermission();
    commit({ ...current.current, desktop: perm === "granted" ? !current.current.desktop : false });
  };
  const canDesktop = typeof window !== "undefined" && typeof Notification !== "undefined";
  const blocked = canDesktop && Notification.permission === "denied";

  return (
    <>
      <div className={s.wrap} ref={panel}>
        <button className={s.bell} onClick={toggle} aria-expanded={open} aria-label={unread ? `updates, ${unread} new` : "updates"}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
            <path d="M10.3 20a1.94 1.94 0 0 0 3.4 0" />
          </svg>
          {unread > 0 && <span className={s.badge}>{unread > 99 ? "99+" : unread}</span>}
        </button>
        {open && (
          <div className={s.panel} role="dialog" aria-label="updates">
            <div className={s.panelHead}>
              <strong>updates</strong>
              <button className={s.link} onClick={markRead} disabled={!unread}>
                mark all read
              </button>
            </div>
            {state.items.length === 0 ? (
              <p className={s.none}>nothing yet. New visitors, enquiries, leads and posts will show here.</p>
            ) : (
              <ul className={s.list}>
                {state.items.map((u) => (
                  <li key={u.id} className={u.at > state.readUntil ? s.itemNew : s.item}>
                    <Icon u={u} />
                    <span className={s.text}>
                      <span className={s.title}>{u.title}</span>
                      <span className={s.body}>{u.body}</span>
                    </span>
                    <span className={s.when}>{u.at ? ago(u.at, now) : ""}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className={s.panelFoot}>
              {canDesktop && (
                <button className={s.link} onClick={desktopOn} disabled={blocked}>
                  {blocked ? "desktop alerts blocked in browser settings" : state.desktop ? "desktop alerts: on" : "turn on desktop alerts"}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className={s.toasts} aria-live="polite">
        {toasts.map((u) => (
          <button key={u.id} className={u.important ? s.toastHot : s.toast} onClick={() => setToasts((t) => t.filter((x) => x.id !== u.id))}>
            <Icon u={u} />
            <span className={s.text}>
              <span className={s.title}>{u.title}</span>
              <span className={s.body}>{u.body}</span>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
