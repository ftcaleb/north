"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Stats } from "@/lib/stats";
import { aiSource } from "@/lib/classify";
import type { Source } from "@/lib/sources/types";
import type { MetaData, Post } from "@/lib/sources/meta";
import type { ThreadsData } from "@/lib/sources/threads";
import type { TikTokData } from "@/lib/sources/tiktok";
import type { SocialComment } from "@/lib/comments";
import type { Lead } from "@/lib/sources/leads";
import type { SpeedRun } from "@/lib/sources/speed";
import type { SearchData } from "@/lib/sources/search";
import type { VercelData } from "@/lib/sources/vercel";
import type { InboxThread, ThreadDetail } from "@/lib/inbox";
import { suggestCommentReplies, suggestReplies, type Suggestion } from "@/lib/replies";
import { ago, BarList, Card, Count, countryName, Delta, flag, LineChart, SocialIcon } from "./bits";
import { Notify } from "./Notify";
import { ProspectsCard } from "./Prospects";
import s from "./desk.module.css";

type Sources = { meta: Source<MetaData>; threads?: Source<ThreadsData>; tiktok?: Source<TikTokData>; leads: Source<Lead[]>; speed: Source<SpeedRun[]>; search: Source<SearchData> };

const RANGES = [
  { n: 1, label: "today" },
  { n: 7, label: "7 days" },
  { n: 30, label: "30 days" },
  { n: 90, label: "90 days" },
];

const SOURCE_NAMES: Record<string, string> = {
  "facebook.com": "Facebook",
  facebook: "Facebook",
  "instagram.com": "Instagram",
  instagram: "Instagram",
  "linkedin.com": "LinkedIn",
  linkedin: "LinkedIn",
  "x.com": "X",
  x: "X",
  "tiktok.com": "TikTok",
  tiktok: "TikTok",
  google: "Google search",
  "bing.com": "Bing",
  "chatgpt.com": "ChatGPT",
  "perplexity.ai": "Perplexity",
  gemini: "Gemini",
  copilot: "Copilot",
  "claude.ai": "Claude",
  direct: "Direct / apps",
  "google.com": "Google search",
  "t.co": "X",
  "lnkd.in": "LinkedIn",
  "duckduckgo.com": "DuckDuckGo",
  threads: "Threads",
};
const srcName = (k: string) => SOURCE_NAMES[k] || k;

export function Desk() {
  const [range, setRange] = useState(7);
  // After the one-time TikTok sign-in, /api/tiktok/callback returns here with ?tiktok=connected (or the reason it failed).
  const [tiktokMsg, setTiktokMsg] = useState<string | null>(null);
  useEffect(() => {
    const v = new URLSearchParams(location.search).get("tiktok");
    if (!v) return;
    setTiktokMsg(v === "connected" ? "TikTok is connected. Its videos show in views and posts within a minute." : `TikTok didn't connect: ${v}`);
    history.replaceState(null, "", location.pathname);
  }, []);
  const [stats, setStats] = useState<Stats | null>(null);
  const [sources, setSources] = useState<Sources | null>(null);
  const [vercel, setVercel] = useState<Source<VercelData> | null>(null);
  const [now, setNow] = useState(Date.now());
  const [pulse, setPulse] = useState(0);
  const lastEvent = useRef(0);

  const loadStats = useCallback(async () => {
    try {
      const r = await fetch(`/api/stats?range=${range}`, { cache: "no-store" });
      if (r.status === 401) return location.assign("/login");
      const j: Stats = await r.json();
      const newest = j.feed[0]?.at || 0;
      if (lastEvent.current && newest > lastEvent.current) setPulse((p) => p + 1);
      lastEvent.current = newest;
      setStats(j);
    } catch {
      /* keep the last good numbers */
    }
  }, [range]);

  const loadSources = useCallback(async () => {
    try {
      const r = await fetch("/api/sources", { cache: "no-store" });
      if (r.ok) setSources(await r.json());
    } catch {
      /* keep the last good data */
    }
  }, []);

  useEffect(() => {
    loadStats();
    // Every 5 s while the tab is in view, every 30 s in the background (so updates and desktop alerts still arrive).
    let tick = 0;
    const id = setInterval(() => {
      tick++;
      if (document.visibilityState === "visible" || tick % 6 === 0) loadStats();
    }, 5000);
    return () => clearInterval(id);
  }, [loadStats]);

  // Vercel Web Analytics follows the chosen range; refreshed every 5 minutes (Vercel's own counts lag a little).
  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const r = await fetch(`/api/vercel?range=${range}`, { cache: "no-store" });
        if (r.ok && live) setVercel(await r.json());
      } catch {
        /* keep the last good numbers */
      }
    };
    load();
    const id = setInterval(load, 5 * 60_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [range]);

  useEffect(() => {
    loadSources();
    const id = setInterval(loadSources, 5 * 60_000);
    return () => clearInterval(id);
  }, [loadSources]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const lastBrief = useMemo(() => stats?.feed.find((e) => e.t === "brief"), [stats]);
  // The beacon misses enquiries when a blocker or an in-app browser stops it, so the lead sheet is counted too
  // (same range, SAST days, test entries left out) and the higher of the two is shown.
  const sheetBriefs = useMemo(() => {
    const leads = sources?.leads.data;
    if (!leads) return null;
    const from = new Date(Date.now() + 2 * 3600_000 - (Math.max(range, 1) - 1) * 86400_000).toISOString().slice(0, 10);
    const inRange = leads.filter((l) => (l.received || "").slice(0, 10) >= from && !/\btest\b/i.test(`${l.organisation} ${l.need} ${l.initials}`));
    return { n: inRange.length, last: inRange.map((l) => l.received).sort().at(-1) || "" };
  }, [sources, range]);
  const beaconBriefs = stats?.total.briefs ?? 0;
  const useSheet = !!sheetBriefs && sheetBriefs.n > beaconBriefs;
  const rangeLabel = RANGES.find((r) => r.n === range)?.label || "";

  return (
    <main className={s.page}>
      <header className={s.top}>
        <div className={s.brand}>
          <img src="/mark.svg" alt="" width={30} height={30} />
          <span>
            north<span className="serif"> desk.</span>
          </span>
        </div>
        <nav className={`glass ${s.ranges}`} aria-label="time range">
          {RANGES.map((r) => (
            <button key={r.n} className={range === r.n ? s.rangeOn : s.range} onClick={() => setRange(r.n)} aria-pressed={range === r.n}>
              {r.label}
            </button>
          ))}
        </nav>
        <div className={s.actions}>
          <Notify stats={stats} sources={sources} />
          <form method="post" action="/api/logout">
            <button className={s.ghost}>sign out</button>
          </form>
        </div>
      </header>

      {stats && !stats.ok && <p className={`glass ${s.banner}`}>{stats.reason}</p>}
      {tiktokMsg && <p className={`glass ${s.banner}`}>{tiktokMsg}</p>}

      {/* Now strip */}
      <section className={s.now}>
        <div className={`glass ${s.stat}`}>
          <span className={s.statLabel}>
            <i key={pulse} className={s.pulse} aria-hidden /> on the site now
          </span>
          <span className={s.statBig}>
            <Count value={stats?.liveNow ?? 0} />
          </span>
          <span className="muted">active in the last 5 minutes</span>
        </div>
        <div className={`glass ${s.stat}`}>
          <span className={s.statLabel}>visits today</span>
          <span className={s.statBig}>
            <Count value={stats?.today.pv ?? 0} />
          </span>
          {stats && <Delta now={stats.today.pv} before={stats.yesterday.pv} />}
        </div>
        <div className={`glass ${s.stat}`}>
          <span className={s.statLabel}>visitors · {rangeLabel}</span>
          <span className={s.statBig}>
            <Count value={stats?.total.uv ?? 0} />
          </span>
          <span className="muted">
            <Count value={stats?.total.pv ?? 0} /> visits
          </span>
        </div>
        <div className={`glass ${s.stat}`}>
          <span className={s.statLabel}>enquiries · {rangeLabel}</span>
          <span className={s.statBig}>
            <Count value={useSheet ? sheetBriefs!.n : beaconBriefs} />
          </span>
          <span className="muted">
            {useSheet
              ? `from the lead sheet · last one ${sheetBriefs!.last.slice(0, 10)}`
              : lastBrief
                ? `last one ${ago(lastBrief.at, now)} · ${srcName(lastBrief.source)}`
                : "none in this range"}
          </span>
        </div>
      </section>

      <div className={s.grid}>
        <VercelCard src={vercel} rangeLabel={rangeLabel} />

        <Card title="traffic" className={s.span8} hint="visits = page views; visitors = different people per day (counted with a daily-changing anonymous key)">
          {stats && stats.series.length ? <LineChart points={stats.series} /> : <p className={s.empty}>waiting for the first visit…</p>}
        </Card>

        <Card title="live" className={`${s.span4} ${s.feedCard}`} aside={<span className={s.liveDot}>live</span>}>
          {!stats?.feed.length ? (
            <p className={s.empty}>new visits appear here within seconds.</p>
          ) : (
            <ol className={s.feed}>
              {stats.feed.slice(0, 18).map((e) => (
                <li key={`${e.at}-${e.v}-${e.path}`} className={e.t === "brief" ? s.feedBrief : s.feedRow}>
                  <span className={s.feedFlag}>
                    <SocialIcon k={e.source} size={26} />
                  </span>
                  <span className={s.feedMain}>
                    <strong>{e.t === "brief" ? "enquiry sent" : e.path}</strong>
                    <span className="muted">
                      {srcName(e.source)}
                      {e.camp ? ` · ${e.camp}` : ""} · {e.dev}
                      {` · ${e.city ? `${e.city}, ` : ""}${countryName(e.country)}`}
                    </span>
                  </span>
                  <time className={`${s.feedTime} num`}>{ago(e.at, now)}</time>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card title="where visits come from" className={s.span4} hint="UTM source if the link had one, otherwise the site that sent them. Enquiries counted by the same source.">
          <BarList rows={stats?.sources || []} empty="no visits in this range yet" label={(k) => (
              <span className={s.platform}>
                <SocialIcon k={k} size={20} /> {srcName(k)}
              </span>
            )} />
        </Card>
        <Card title="campaigns (post links)" className={s.span4} hint="utm_campaign from the tracked links in your post captions, with the enquiries that followed">
          <BarList rows={stats?.campaigns || []} empty="no tracked post links clicked in this range" />
        </Card>
        <Card title="pages" className={s.span4}>
          <BarList rows={stats?.pages || []} empty="no page views in this range" />
        </Card>

        <AllTimeCard meta={sources?.meta} threads={sources?.threads} tiktok={sources?.tiktok} />
        <PostsCard meta={sources?.meta} threads={sources?.threads} tiktok={sources?.tiktok} campaigns={stats?.campaigns || []} />
        <CommentsCard />

        <ProspectsCard />
        <LeadsCard src={sources?.leads} />
        <InboxCard />

        <Card title="countries" className={s.span4}>
          <BarList rows={stats?.countries || []} empty="—" label={(k) => `${flag(k)} ${countryName(k)}`} />
        </Card>
        <Card title="devices" className={s.span4}>
          <BarList rows={stats?.devices || []} empty="—" />
        </Card>
        <Card title="browsers & apps" className={s.span4} hint="in-app means they opened the link inside Instagram, Facebook, LinkedIn or TikTok">
          <BarList rows={stats?.browsers || []} empty="—" />
        </Card>

        <SearchCard src={sources?.search} />
        <SpeedCard src={sources?.speed} />
        <AiCard rows={stats?.sources || []} rangeLabel={rangeLabel} />
        <Connections stats={stats} sources={sources} vercel={vercel} />
      </div>

      <footer className={s.foot}>
        <span className="muted">
          updated {stats ? ago(stats.now, now) : "…"} · visits refresh every 5 s, outside sources every 5 min · no cookies or IP addresses are stored for visitors
        </span>
      </footer>
    </main>
  );
}

function Status({ src }: { src?: Source<unknown> }) {
  if (!src) return <span className={s.chipWait}>loading</span>;
  if (src.status === "live") return <span className={s.chipLive}>live</span>;
  if (src.status === "needs-setup") return <span className={s.chipWait}>needs setup</span>;
  return <span className={s.chipErr}>error</span>;
}

function SetupNote({ src }: { src?: Source<unknown> }) {
  if (!src || src.status === "live") return null;
  return <p className={s.note}>{src.note}</p>;
}

const DAY = 86_400_000;
type Plat = "instagram" | "facebook" | "threads" | "tiktok";
const PLAT_NAME: Record<Plat, string> = { instagram: "Instagram", facebook: "Facebook", threads: "Threads", tiktok: "TikTok" };
const fmt = (n: number) => n.toLocaleString("en-ZA");

/** Every post from Instagram, Facebook, Threads and TikTok, newest first. */
function allPosts(meta?: Source<MetaData>, threads?: Source<ThreadsData>, tiktok?: Source<TikTokData>): Post[] {
  return [...(meta?.data?.posts || []), ...(threads?.data?.posts || []), ...(tiktok?.data?.posts || [])].sort((a, b) => (a.at < b.at ? 1 : -1));
}

/** All-time and 30-day views per platform: every post Meta and Threads return, added up. X and LinkedIn are posted via Buffer and not connected. */
function AllTimeCard({ meta, threads, tiktok }: { meta?: Source<MetaData>; threads?: Source<ThreadsData>; tiktok?: Source<TikTokData> }) {
  const since = Date.now() - 30 * DAY;
  const posts = allPosts(meta, threads, tiktok);
  const plats: { k: Plat; src?: Source<unknown>; known: boolean }[] = [
    { k: "instagram", src: meta, known: !!meta?.data?.viewsKnown },
    { k: "facebook", src: meta, known: !!meta?.data?.posts.some((p) => p.platform === "facebook" && p.metrics.views !== undefined) },
    { k: "threads", src: threads, known: !!threads?.data?.posts.some((p) => p.metrics.views !== undefined) },
    { k: "tiktok", src: tiktok, known: !!tiktok?.data },
  ];
  const rows = plats.map((p) => {
    const mine = posts.filter((x) => x.platform === p.k);
    const recent = mine.filter((x) => Date.parse(x.at) >= since);
    const add = (list: Post[], k: string) => list.reduce((t, x) => t + (x.metrics[k] || 0), 0);
    return { ...p, live: p.src?.status === "live", posts: mine.length, views: add(mine, "views"), views30: add(recent, "views"), posts30: recent.length, likes30: add(recent, "likes") };
  });
  const live = rows.filter((r) => r.live && r.known);
  const total = live.reduce((t, r) => t + r.views, 0);
  const total30 = live.reduce((t, r) => t + r.views30, 0);
  const posts30 = rows.reduce((t, r) => t + r.posts30, 0);
  const loading = !meta && !threads;
  return (
    <Card
      title="views · socials"
      className={s.span12}
      aside={<Status src={meta} />}
      hint="Views as each platform counts them, added up over every post it returns (all time) and over posts from the last 30 days. Refreshed about every 10 minutes."
    >
      <SetupNote src={meta} />
      <SetupNote src={threads} />
      <SetupNote src={tiktok} />
      {meta?.data && !meta.data.viewsKnown && (
        <p className={s.note}>
          Meta isn&apos;t sharing Instagram view counts with the Desk, so they show as —, not 0.
          {meta.data.insightsError ? ` Meta says: "${meta.data.insightsError}".` : ""}
        </p>
      )}
      {threads?.data?.tokenNote && <p className={s.note}>{threads.data.tokenNote}</p>}
      {loading ? (
        <p className={s.empty}>loading…</p>
      ) : (
        <>
          <div className={s.miniStats}>
            <div>
              <span className={s.statMid}>{live.length ? <Count value={total} /> : "—"}</span>
              <span className="muted">views, all time</span>
            </div>
            <div>
              <span className={s.statMid}>{live.length ? <Count value={total30} /> : "—"}</span>
              <span className="muted">views, last 30 days</span>
            </div>
            <div>
              <span className={s.statMid}>
                <Count value={posts30} />
              </span>
              <span className="muted">posts in 30 days</span>
            </div>
            <div>
              <span className={s.statMid}>
                <Count value={posts.length} />
              </span>
              <span className="muted">posts counted</span>
            </div>
          </div>
          <ul className={s.allTime}>
            {rows.map((r) => (
              <li key={r.k}>
                <span className={s.platform}>
                  <SocialIcon k={r.k} size={20} /> {PLAT_NAME[r.k]}
                </span>
                {!r.live ? (
                  <span className="muted">{r.src ? (r.src.status === "needs-setup" ? "needs setup" : "not loading, see connections") : "loading"}</span>
                ) : (
                  <span>
                    <strong>{r.known ? fmt(r.views) : "—"}</strong> <span className="muted">all time · </span>
                    <strong>{r.known ? fmt(r.views30) : "—"}</strong>{" "}
                    <span className="muted">
                      30 days · {r.posts} posts · {fmt(r.likes30)} likes in 30 days
                    </span>
                  </span>
                )}
              </li>
            ))}
            {(["x", "linkedin"] as const).map((k) => (
              <li key={k}>
                <span className={s.platform}>
                  <SocialIcon k={k} size={20} /> {k === "x" ? "X" : "LinkedIn"}
                </span>
                <span className="muted">not connected (posted via Buffer)</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/** info@northtech.africa from the Desk: newest threads, open one, reply (with a confirm step) through the lead sheet's script. */
function InboxCard() {
  const [threads, setThreads] = useState<InboxThread[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [setup, setSetup] = useState<string | null>(null);
  const [open, setOpen] = useState<ThreadDetail | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [sugs, setSugs] = useState<Suggestion[] | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/inbox", { cache: "no-store" });
      if (r.status === 401) return location.assign("/login");
      const j = await r.json();
      if (j.ok) {
        setThreads(j.threads);
        setErr(null);
        setSetup(null);
      } else {
        setErr(j.error || null);
        setSetup(j.setup || null);
      }
    } catch {
      setErr("couldn't reach the inbox");
    }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 120_000);
    return () => clearInterval(t);
  }, [load]);

  const openThread = async (id: string) => {
    setLoadingId(id);
    setSent(null);
    setConfirm(false);
    setText("");
    setSugs(null);
    try {
      const r = await fetch(`/api/inbox?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      const j = await r.json();
      if (j.ok) setOpen(j.thread);
      else setErr(j.error || "couldn't open the thread");
    } finally {
      setLoadingId(null);
    }
  };

  const suggest = () => {
    if (open) setSugs(suggestReplies(open));
  };
  useEffect(() => {
    if (!sugs) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setSugs(null);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [sugs]);

  const lastOther = open ? [...open.messages].reverse().find((m) => !m.mine) : undefined;
  const send = async () => {
    if (!open) return;
    setSending(true);
    try {
      const r = await fetch("/api/inbox", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: open.id, text }) });
      const j = await r.json();
      if (j.ok) {
        setSent(`sent to ${j.to}`);
        setText("");
        setConfirm(false);
        openThread(open.id);
        load();
      } else setErr(j.error || "the reply didn't send");
    } finally {
      setSending(false);
    }
  };

  return (
    <Card title="inbox · info@northtech.africa" className={s.span12} hint="Newest threads in the inbox. Replies go out from the inbox itself, to the last person who wrote, after you confirm.">
      {setup && <p className={s.note}>{setup}</p>}
      {err && !setup && <p className={s.note}>{err}</p>}
      {!threads && !err && !setup && <p className={s.empty}>loading the inbox…</p>}
      {threads && !threads.length && <p className={s.empty}>the inbox is empty.</p>}
      {threads && threads.length > 0 && (
        <div className={s.inbox}>
          <ul className={s.inboxList}>
            {threads.map((t) => (
              <li key={t.id}>
                <button className={open?.id === t.id ? s.inboxRowOn : s.inboxRow} onClick={() => openThread(t.id)} aria-pressed={open?.id === t.id}>
                  <span className={s.inboxTop}>
                    <strong className={t.unread ? s.inboxUnread : undefined}>{t.from.replace(/<.*>/, "").trim() || t.from}</strong>
                    <span className="muted">{ago(Date.parse(t.date), Date.now())}</span>
                  </span>
                  <span className={s.inboxSubject}>
                    {t.subject}
                    {t.count > 1 ? ` (${t.count})` : ""}
                  </span>
                  <span className={s.inboxSnippet}>{loadingId === t.id ? "opening…" : t.snippet}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className={s.inboxThread}>
            {!open && <p className={s.empty}>open a thread to read it and reply.</p>}
            {open && (
              <>
                <h3 className={s.inboxH}>{open.subject}</h3>
                <ol className={s.inboxMsgs}>
                  {open.messages.map((m, i) => (
                    <li key={i} className={m.mine ? s.msgMine : s.msg}>
                      <span className={s.inboxTop}>
                        <strong>{m.mine ? "you" : m.from.replace(/<.*>/, "").trim() || m.from}</strong>
                        <span className="muted">{new Date(m.date).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" })}</span>
                      </span>
                      <p className={s.msgText}>{m.text}</p>
                    </li>
                  ))}
                </ol>
                {lastOther ? (
                  <div className={s.compose}>
                    <div className={s.sugBar}>
                      <button className={s.btnGhost} onClick={suggest}>
                        suggested replies
                      </button>
                    </div>
                    {sugs && (
                      <div className={s.modalBack} onMouseDown={(e) => e.target === e.currentTarget && setSugs(null)}>
                        <div className={s.modal} role="dialog" aria-modal="true" aria-label="suggested replies">
                          <div className={s.modalHead}>
                            <strong>suggested replies</strong>
                            <button className={s.btnGhost} onClick={() => setSugs(null)} aria-label="close">
                              close
                            </button>
                          </div>
                          <p className={s.note}>pick one: it goes into the reply box for you to edit. nothing is sent until you press reply and confirm.</p>
                          <ul className={s.sugList}>
                            {sugs.map((x, i) => (
                              <li key={i}>
                                <button
                                  className={s.sugCard}
                                  onClick={() => {
                                    setText(x.text);
                                    setConfirm(false);
                                    setSent(null);
                                    setSugs(null);
                                  }}
                                >
                                  <span className={s.sugLabel}>{x.label}</span>
                                  <span className={s.sugText}>{x.text}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}
                    <textarea
                      className={s.composeBox}
                      value={text}
                      onChange={(e) => {
                        setText(e.target.value);
                        setConfirm(false);
                        setSent(null);
                      }}
                      rows={5}
                      placeholder={`Reply to ${(lastOther.replyTo || lastOther.from).replace(/<.*>/, "").trim() || lastOther.replyTo || lastOther.from}…`}
                      maxLength={5000}
                    />
                    <div className={s.composeBar}>
                      {sent && <span className={s.chipLive}>{sent}</span>}
                      {!confirm ? (
                        <button className={s.btn} disabled={text.trim().length < 2 || sending} onClick={() => setConfirm(true)}>
                          reply
                        </button>
                      ) : (
                        <>
                          <span className="muted">send to {lastOther.replyTo || lastOther.from}?</span>
                          <button className={s.btnGhost} onClick={() => setConfirm(false)} disabled={sending}>
                            cancel
                          </button>
                          <button className={s.btn} onClick={send} disabled={sending}>
                            {sending ? "sending…" : "yes, send"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className={s.note}>only your own messages in this thread, nothing to reply to.</p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

/** One piece of content goes out to Instagram, Facebook and Threads on the same day: those posts share a row here. */
type Piece = { key: string; at: string; caption: string; thumb?: string; posts: Post[]; views: number; likes: number; comments: number; campaigns: string[] };
const PLAT_ORDER: Post["platform"][] = ["instagram", "facebook", "threads", "tiktok"];
const count = (n: number, word: string) => `${fmt(n)} ${word}${n === 1 ? "" : "s"}`;

function groupPieces(posts: Post[]): Piece[] {
  const day = (iso: string) => new Date(Date.parse(iso) + 2 * 3600_000).toISOString().slice(0, 10);
  const by = new Map<string, Piece>();
  for (const p of posts) {
    const first = p.caption.split("\n")[0] || "";
    const words = first.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 24);
    const key = words ? `${day(p.at)}|${words}` : `${p.platform}|${p.id}`;
    const g = by.get(key) || { key, at: p.at, caption: first, posts: [], views: 0, likes: 0, comments: 0, campaigns: [] };
    g.posts.push(p);
    g.views += p.metrics.views || 0;
    g.likes += p.metrics.likes || 0;
    g.comments += p.metrics.comments || 0;
    if (p.campaign && !g.campaigns.includes(p.campaign)) g.campaigns.push(p.campaign);
    if (!g.thumb && p.thumb) g.thumb = p.thumb;
    if (!g.caption && first) g.caption = first;
    if (Date.parse(p.at) < Date.parse(g.at)) g.at = p.at;
    by.set(key, g);
  }
  for (const g of by.values()) g.posts.sort((a, b) => PLAT_ORDER.indexOf(a.platform) - PLAT_ORDER.indexOf(b.platform));
  return [...by.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Posts from the last 30 days, one row per piece with each platform's views beside it; the three most viewed are marked. */
function PostsCard({ meta, threads, tiktok, campaigns }: { meta?: Source<MetaData>; threads?: Source<ThreadsData>; tiktok?: Source<TikTokData>; campaigns: { key: string; n: number; briefs?: number }[] }) {
  const [sort, setSort] = useState<"new" | "views">("new");
  const [all, setAll] = useState(false);
  const clicks = new Map(campaigns.map((c) => [c.key, c]));
  const since = Date.now() - 30 * DAY;
  const pieces = groupPieces(allPosts(meta, threads, tiktok).filter((p) => Date.parse(p.at) >= since));
  const ranked = [...pieces].sort((a, b) => b.views - a.views);
  const top = new Set(ranked.filter((g) => g.views > 0).slice(0, 3).map((g) => g.key));
  const maxViews = Math.max(1, ranked[0]?.views || 0);
  const list = sort === "views" ? ranked : pieces;
  const shown = all ? list : list.slice(0, 6);
  const total = pieces.reduce((t, g) => t + g.views, 0);
  const date = (iso: string) => new Date(iso).toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
  const live = meta?.status === "live" || threads?.status === "live" || tiktok?.status === "live";
  return (
    <Card
      title="posts · last 30 days"
      className={s.span12}
      aside={
        <span className={s.postsAside}>
          <span className={s.seg} role="group" aria-label="sort posts">
            <button className={sort === "new" ? s.segOn : s.segBtn} onClick={() => setSort("new")} aria-pressed={sort === "new"}>
              newest
            </button>
            <button className={sort === "views" ? s.segOn : s.segBtn} onClick={() => setSort("views")} aria-pressed={sort === "views"}>
              most viewed
            </button>
          </span>
          <Status src={meta} />
        </span>
      }
      hint="One row per piece: the same video on Instagram, Facebook, Threads and TikTok on the same day is grouped, with each platform's views beside it. The three most viewed are marked. Site visits and enquiries come from the post's tracked link."
    >
      {live && !pieces.length && <p className={s.empty}>no posts in the last 30 days.</p>}
      {pieces.length > 0 && (
        <>
          <p className={s.piecesSum}>
            <span className="num">{fmt(total)}</span> views across <span className="num">{pieces.length}</span> pieces
          </p>
          <ul className={s.pieces}>
            {shown.map((g) => {
              const visits = g.campaigns.reduce((t, k) => t + (clicks.get(k)?.n || 0), 0);
              const briefs = g.campaigns.reduce((t, k) => t + (clicks.get(k)?.briefs || 0), 0);
              const isTop = top.has(g.key);
              return (
                <li key={g.key} className={isTop ? `${s.piece} ${s.pieceTop}` : s.piece}>
                  <span className={s.thumbWrap}>
                    {g.thumb ? <img src={g.thumb} alt="" width={44} height={56} className={s.thumb} /> : <span className={s.thumb} />}
                  </span>
                  <span className={s.pieceText}>
                    <span className={s.postDate}>
                      {date(g.at)}
                      {isTop && <span className={s.topChip}>top</span>}
                    </span>
                    <span className={s.postLine}>{g.caption || "(no caption)"}</span>
                  </span>
                  <span className={s.platChips}>
                    {g.posts.map((p) => (
                      <a
                        key={p.platform + p.id}
                        href={p.permalink}
                        target="_blank"
                        rel="noreferrer"
                        className={s.platChip}
                        title={`${PLAT_NAME[p.platform]}: ${p.metrics.views ?? 0} views, ${p.metrics.likes ?? 0} likes, ${p.metrics.comments ?? 0} comments. Opens the post.`}
                      >
                        <SocialIcon k={p.platform} size={18} />
                        <span className="num">{p.metrics.views !== undefined ? fmt(p.metrics.views) : "—"}</span>
                      </a>
                    ))}
                  </span>
                  <span className={s.pieceViews}>
                    <strong className="num">{fmt(g.views)}</strong>
                    <span className={s.viewBar} aria-hidden="true">
                      <span style={{ width: `${Math.round((g.views / maxViews) * 100)}%` }} />
                    </span>
                  </span>
                  <span className={s.pieceMeta}>
                    <span>
                      {count(g.likes, "like")} · {count(g.comments, "comment")}
                    </span>
                    <span>{g.campaigns.length ? `${count(visits, "site visit")} · ${briefs === 1 ? "1 enquiry" : `${briefs} enquiries`}` : "no tracked link"}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          {list.length > 6 && (
            <button className={s.moreBtn} onClick={() => setAll(!all)}>
              {all ? "show fewer" : `show all ${list.length}`}
            </button>
          )}
        </>
      )}
      <p className={s.note}>X and LinkedIn aren&apos;t counted here: they post through Buffer, which doesn&apos;t share views. Their clicks still show under sources and campaigns.</p>
    </Card>
  );
}

/** Comments on our Instagram, Facebook and Threads posts, unanswered first. Replies are drafted here and posted only after send + confirm. */
function CommentsCard() {
  const [data, setData] = useState<{ comments: SocialComment[]; notes: string[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<SocialComment | null>(null);
  const [text, setText] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [sendErr, setSendErr] = useState<string | null>(null);

  const load = useCallback(async (fresh = false) => {
    try {
      const r = await fetch(`/api/comments${fresh ? "?fresh=1" : ""}`, { cache: "no-store" });
      if (r.status === 401) return location.assign("/login");
      const j = await r.json();
      if (j.ok) {
        setData({ comments: j.comments, notes: j.notes || [] });
        setErr(null);
      } else setErr(j.error || "couldn't load the comments");
    } catch {
      setErr("couldn't reach the comments");
    }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(() => load(), 5 * 60_000);
    return () => clearInterval(t);
  }, [load]);

  const close = useCallback(() => {
    if (!sending) setOpen(null);
  }, [sending]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open, close]);

  const openComment = (c: SocialComment) => {
    setOpen(c);
    setText("");
    setConfirm(false);
    setSent(null);
    setSendErr(null);
  };
  const sugs = useMemo(() => (open ? suggestCommentReplies(open) : []), [open]);
  const max = open ? (open.platform === "threads" ? 500 : open.platform === "instagram" ? 2200 : 8000) : 0;

  const send = async () => {
    if (!open) return;
    setSending(true);
    setSendErr(null);
    try {
      const r = await fetch("/api/comments/reply", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ platform: open.platform, id: open.id, text }),
      });
      if (r.status === 401) return location.assign("/login");
      const j = await r.json();
      if (j.ok) {
        setSent(`posted on ${PLAT_NAME[open.platform]}`);
        setOpen({ ...open, answered: true, replies: [...open.replies, { who: "you", text: text.trim(), at: new Date().toISOString(), mine: true }] });
        setText("");
        setConfirm(false);
        load(true);
      } else setSendErr(j.error || "the reply didn't post");
    } catch {
      setSendErr("couldn't reach the Desk, the reply wasn't posted");
    } finally {
      setSending(false);
    }
  };

  const list = data?.comments || [];
  const waiting = list.filter((c) => !c.answered).length;
  return (
    <Card
      title="comments · socials"
      className={s.span12}
      aside={
        data ? (
          data.notes.length && !list.length ? (
            <span className={s.chipErr}>not loading</span>
          ) : (
            <span className={waiting ? s.chipErr : s.chipLive}>{waiting ? `${waiting} need a reply` : data.notes.length ? "all answered (some not loading)" : "all answered"}</span>
          )
        ) : undefined
      }
      hint="Comments on the last 20 posts on Instagram, Facebook and Threads, the ones we haven't replied to first. Open one for suggested replies. Nothing is posted until you press send and confirm."
    >
      {err && <p className={s.note}>{err}</p>}
      {data?.notes.map((n) => (
        <p key={n} className={s.note}>
          {n}
        </p>
      ))}
      {!data && !err && <p className={s.empty}>loading the comments…</p>}
      {data && !list.length && <p className={s.empty}>no comments on the recent posts yet.</p>}
      {list.length > 0 && (
        <ul className={s.commentList}>
          {list.map((c) => (
            <li key={c.platform + c.id}>
              <button className={open?.id === c.id ? s.inboxRowOn : s.inboxRow} onClick={() => openComment(c)}>
                <span className={s.inboxTop}>
                  <span className={s.platform}>
                    <SocialIcon k={c.platform} size={18} />
                    <strong className={c.answered ? undefined : s.inboxUnread}>{c.platform === "facebook" ? c.who : `@${c.who}`}</strong>
                  </span>
                  <span className="muted">{ago(Date.parse(c.at), Date.now())}</span>
                </span>
                <span className={s.commentText}>{c.text || "(no text)"}</span>
                <span className={s.inboxSnippet}>
                  {c.answered ? "answered · " : ""}on: {c.post || "(no caption)"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <div className={s.modalBack} onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div className={s.modal} role="dialog" aria-modal="true" aria-label="reply to a comment">
            <div className={s.modalHead}>
              <strong className={s.platform}>
                <SocialIcon k={open.platform} size={20} /> {PLAT_NAME[open.platform]} comment
              </strong>
              <button className={s.btnGhost} onClick={close} aria-label="close" disabled={sending}>
                close
              </button>
            </div>
            <ol className={s.inboxMsgs}>
              <li className={s.msg}>
                <span className={s.inboxTop}>
                  <strong>{open.platform === "facebook" ? open.who : `@${open.who}`}</strong>
                  <span className="muted">{new Date(open.at).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" })}</span>
                </span>
                <p className={s.msgText}>{open.text}</p>
                <span className={s.inboxSnippet}>
                  on: {open.post || "(no caption)"} ·{" "}
                  <a href={open.permalink} target="_blank" rel="noreferrer">
                    open ↗
                  </a>
                </span>
              </li>
              {open.replies.map((r, i) => (
                <li key={i} className={r.mine ? s.msgMine : s.msg}>
                  <span className={s.inboxTop}>
                    <strong>{r.mine ? "you" : r.who}</strong>
                    <span className="muted">{ago(Date.parse(r.at), Date.now())}</span>
                  </span>
                  <p className={s.msgText}>{r.text}</p>
                </li>
              ))}
            </ol>
            <p className={s.note}>suggested replies: pick one, it goes into the box for you to edit. nothing is posted until you press send and confirm.</p>
            <ul className={s.sugList}>
              {sugs.map((x, i) => (
                <li key={i}>
                  <button
                    className={s.sugCard}
                    onClick={() => {
                      setText(x.text);
                      setConfirm(false);
                      setSent(null);
                    }}
                  >
                    <span className={s.sugLabel}>{x.label}</span>
                    <span className={s.sugText}>{x.text}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className={`${s.compose} ${s.commentCompose}`}>
              <textarea
                className={s.composeBox}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setConfirm(false);
                  setSent(null);
                }}
                rows={4}
                placeholder={`Reply to ${open.platform === "facebook" ? open.who : `@${open.who}`}…`}
                maxLength={max}
              />
              {sendErr && <p className={s.note}>{sendErr}</p>}
              <div className={s.composeBar}>
                <span className="muted">
                  {text.length}/{max}
                </span>
                {sent && <span className={s.chipLive}>{sent}</span>}
                {!confirm ? (
                  <button className={s.btn} disabled={text.trim().length < 2 || sending} onClick={() => setConfirm(true)}>
                    send
                  </button>
                ) : (
                  <>
                    <span className="muted">Post this reply publicly on {PLAT_NAME[open.platform]}?</span>
                    <button className={s.btnGhost} onClick={() => setConfirm(false)} disabled={sending}>
                      cancel
                    </button>
                    <button className={s.btn} onClick={send} disabled={sending}>
                      {sending ? "posting…" : "yes, post it"}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

function LeadsCard({ src }: { src?: Source<Lead[]> }) {
  const leads = src?.data || [];
  return (
    <Card title="enquiries (lead sheet)" className={s.span12} aside={<Status src={src} />}>
      <SetupNote src={src} />
      {src?.status === "live" && !leads.length && <p className={s.empty}>no enquiries in the sheet yet.</p>}
      {leads.length > 0 && (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>received</th>
                <th>who</th>
                <th>organisation</th>
                <th>needs</th>
                <th>budget</th>
                <th>came from</th>
                <th>status</th>
              </tr>
            </thead>
            <tbody>
              {leads.slice(0, 12).map((l) => (
                <tr key={l.ref}>
                  <td className="num">{l.received}</td>
                  <td>{l.initials}</td>
                  <td>{l.organisation}</td>
                  <td>{l.need}</td>
                  <td>{l.budget}</td>
                  <td>{[l.source, l.campaign].filter(Boolean).join(" · ") || "—"}</td>
                  <td>{l.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {leads.length > 0 && (
        <ul className={s.cards}>
          {leads.slice(0, 12).map((l) => (
            <li key={l.ref} className={s.leadCard}>
              <div className={s.leadTop}>
                <strong>{l.organisation || l.initials || "—"}</strong>
                <span className={s.leadStatus}>{l.status}</span>
              </div>
              <span className="muted">
                {l.received}
                {l.initials ? ` · ${l.initials}` : ""}
              </span>
              {(l.need || l.budget) && <span>{[l.need, l.budget].filter(Boolean).join(" · ")}</span>}
              <span className="muted">from {[l.source, l.campaign].filter(Boolean).join(" · ") || "—"}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function SearchCard({ src }: { src?: Source<SearchData> }) {
  const d = src?.data;
  return (
    <Card title="google search" className={s.span6} aside={<Status src={src} />} hint="Search Console, last 28 days; Google's data runs 2-3 days behind">
      <SetupNote src={src} />
      {d && (
        <>
          <div className={s.miniStats}>
            <div>
              <span className={s.statMid}>{d.totals.clicks}</span>
              <span className="muted">clicks</span>
            </div>
            <div>
              <span className={s.statMid}>{d.totals.impressions}</span>
              <span className="muted">times shown</span>
            </div>
            <div>
              <span className={s.statMid}>{(d.totals.ctr * 100).toFixed(1)}%</span>
              <span className="muted">click rate</span>
            </div>
            <div>
              <span className={s.statMid}>{d.totals.position ? d.totals.position.toFixed(1) : "—"}</span>
              <span className="muted">avg position</span>
            </div>
          </div>
          <BarList rows={d.queries.map((q) => ({ key: q.key, n: q.impressions }))} empty="no searches yet: Google is still collecting data" />
          <p className={s.note}>
            data {d.from} to {d.to}
          </p>
        </>
      )}
    </Card>
  );
}

function AiCard({ rows, rangeLabel }: { rows: { key: string; n: number; briefs?: number }[]; rangeLabel: string }) {
  const by = new Map<string, { key: string; n: number; briefs: number }>();
  for (const r of rows) {
    const k = aiSource(r.key);
    if (!k) continue;
    const cur = by.get(k) || { key: k, n: 0, briefs: 0 };
    cur.n += r.n;
    cur.briefs += r.briefs || 0;
    by.set(k, cur);
  }
  const list = [...by.values()].sort((a, b) => b.n - a.n);
  const visits = list.reduce((t, r) => t + r.n, 0);
  const briefs = list.reduce((t, r) => t + r.briefs, 0);
  return (
    <Card title="AI assistants" className={s.span12} hint="Visits that came from ChatGPT, Perplexity, Gemini, Copilot or Claude (by the site that sent them, or ChatGPT's utm_source). This is how we see the GEO work landing.">
      <div className={s.miniStats}>
        <div>
          <span className={s.statMid}>{visits}</span>
          <span className="muted">visits · {rangeLabel}</span>
        </div>
        <div>
          <span className={s.statMid}>{briefs}</span>
          <span className="muted">enquiries</span>
        </div>
      </div>
      <BarList rows={list} empty="no visits from AI assistants in this range yet" label={(k) => srcName(k)} />
    </Card>
  );
}

const GOOD = { lcp: 2500, inp: 200, cls: 0.1 };
function SpeedCard({ src }: { src?: Source<SpeedRun[]> }) {
  return (
    <Card title="speed" className={s.span6} aside={<Status src={src} />} hint="PageSpeed Insights lab test, once a day; 'good' is LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1">
      <SetupNote src={src} />
      {src?.data && (
        <div className={s.speed}>
          {src.data.map((r) => (
            <div key={r.strategy} className={s.speedRow}>
              <div className={s.gauge} style={{ ["--v" as string]: `${r.score ?? 0}` }}>
                <span className="num">{r.score ?? "—"}</span>
              </div>
              <div>
                <strong>{r.strategy}</strong>
                <p className="muted">
                  main content in{" "}
                  <span className={r.lcp && r.lcp <= GOOD.lcp ? s.up : s.down}>{r.lcp ? (r.lcp / 1000).toFixed(1) + " s" : "—"}</span> · layout shift{" "}
                  <span className={r.cls !== undefined && r.cls <= GOOD.cls ? s.up : s.down}>{r.cls !== undefined ? r.cls.toFixed(3) : "—"}</span>
                  {r.field?.overall ? ` · real users: ${r.field.overall.toLowerCase()}` : ""}
                </p>
                <p className={s.note}>tested {r.testedAt ? new Date(r.testedAt).toLocaleString("en-ZA") : "—"}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function Connections({ stats, sources, vercel }: { stats: Stats | null; sources: Sources | null; vercel: Source<VercelData> | null }) {
  const rows: [string, string, string][] = [
    ["Vercel Analytics (all visits since 28 Nov)", vercel?.status || "loading", vercel?.note || "visitors, page views, where they came from"],
    ["Live visits (northtech.africa beacon)", stats?.ok ? "live" : "needs setup", stats?.ok ? "counting" : stats?.reason || "loading"],
    ["Instagram & Facebook", sources?.meta.status || "loading", sources?.meta.note || "post numbers and comments from Meta"],
    ["Threads", sources?.threads?.status || "loading", sources?.threads?.note || sources?.threads?.data?.tokenNote || "post numbers and replies from Threads"],
    ["Lead sheet", sources?.leads.status || "loading", sources?.leads.note || "enquiries from the sheet"],
    ["Google Search Console", sources?.search.status || "loading", sources?.search.note || "searches and clicks"],
    ["PageSpeed", sources?.speed.status || "loading", sources?.speed.note || "daily speed test"],
    ["TikTok", sources?.tiktok?.status || "loading", sources?.tiktok?.note || "video views, likes, comments and shares"],
    ["X, LinkedIn", "not connected", "posted via Buffer, which doesn't pass their stats on; clicks still count via tracked links"],
  ];
  return (
    <Card title="connections" className={s.span12}>
      <ul className={s.conn}>
        {rows.map(([name, st, note]) => (
          <li key={name}>
            <span className={st === "live" ? s.chipLive : st === "error" ? s.chipErr : s.chipWait}>{st}</span>
            <strong>{name}</strong>
            <span className="muted">{note}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Referrer hosts as one source each: m.facebook.com, l.facebook.com and facebook.com are all Facebook. */
function refKey(host: string): string {
  if (!host || host === "(none)") return "direct";
  return host.replace(/^(www|m|l|lm|mobile)\./, "");
}

function VercelCard({ src, rangeLabel }: { src: Source<VercelData> | null; rangeLabel: string }) {
  const d = src?.data;
  const refs = new Map<string, { key: string; n: number; briefs?: number }>();
  for (const r of d?.referrers || []) {
    const k = refKey(r.key);
    const cur = refs.get(k) || { key: k, n: 0 };
    cur.n += r.n;
    refs.set(k, cur);
  }
  return (
    <Card
      title={`all site visits · ${rangeLabel}`}
      className={s.span12}
      aside={<Status src={src ?? undefined} />}
      hint="Vercel Web Analytics on northtech.africa, counting since 28 Nov 2026 (the Desk's own live counter started 5 Dec). Visitors are counted once per day per device, without cookies."
    >
      <SetupNote src={src ?? undefined} />
      {d && (
        <div className={s.vercel}>
          <div className={s.miniStats}>
            <div>
              <span className={s.statMid}>
                <Count value={d.visitors} />
              </span>
              <span className="muted">visitors</span>
            </div>
            <div>
              <span className={s.statMid}>
                <Count value={d.views} />
              </span>
              <span className="muted">page views</span>
            </div>
            <div>
              <span className={s.statMid}>{d.visitors ? (d.views / d.visitors).toFixed(1) : "—"}</span>
              <span className="muted">pages per visitor</span>
            </div>
            <div>
              <span className={s.statMid}>{d.bounceRate !== undefined ? `${d.bounceRate}%` : "—"}</span>
              <span className="muted">left after one page</span>
            </div>
          </div>
          {d.series.length > 1 && <LineChart points={d.series} />}
          <div className={s.vercelLists}>
            <div>
              <h3 className={s.label}>where they came from</h3>
              <BarList
                rows={[...refs.values()].sort((a, b) => b.n - a.n)}
                empty="no visits in this range"
                label={(k) => (
                  <span className={s.platform}>
                    <SocialIcon k={k} size={20} /> {srcName(k)}
                  </span>
                )}
              />
            </div>
            <div>
              <h3 className={s.label}>pages</h3>
              <BarList rows={d.pages.map((p) => ({ key: p.key, n: p.n }))} empty="no page views in this range" />
            </div>
            <div>
              <h3 className={s.label}>countries</h3>
              <BarList rows={d.countries.map((c) => ({ key: c.key, n: c.n }))} empty="—" label={(k) => countryName(k)} />
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
