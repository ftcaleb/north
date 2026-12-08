"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Stats } from "@/lib/stats";
import { aiSource } from "@/lib/classify";
import type { Source } from "@/lib/sources/types";
import type { MetaData } from "@/lib/sources/meta";
import type { Lead } from "@/lib/sources/leads";
import type { SpeedRun } from "@/lib/sources/speed";
import type { SearchData } from "@/lib/sources/search";
import type { VercelData } from "@/lib/sources/vercel";
import type { InboxThread, ThreadDetail } from "@/lib/inbox";
import { suggestReplies, type Suggestion } from "@/lib/replies";
import { ago, BarList, Card, Count, countryName, Delta, flag, LineChart, SocialIcon } from "./bits";
import { Notify } from "./Notify";
import s from "./desk.module.css";

type Sources = { meta: Source<MetaData>; leads: Source<Lead[]>; speed: Source<SpeedRun[]>; search: Source<SearchData> };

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
            <Count value={stats?.total.briefs ?? 0} />
          </span>
          <span className="muted">{lastBrief ? `last one ${ago(lastBrief.at, now)} · ${srcName(lastBrief.source)}` : "none tracked yet in this range"}</span>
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

        <AllTimeCard src={sources?.meta} />
        <PostsCard src={sources?.meta} campaigns={stats?.campaigns || []} />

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

/** All-time views across every Instagram and Facebook post Meta returns (TikTok, X and LinkedIn need platform approvals first). */
function AllTimeCard({ src }: { src?: Source<MetaData> }) {
  const t = src?.data?.totals;
  const ig = t?.instagram, fb = t?.facebook;
  const views = (ig?.views || 0) + (fb?.views || 0);
  const rows: { k: string; name: string; v?: number; posts?: number; likes?: number; note?: string }[] = [
    { k: "instagram", name: "Instagram", v: ig?.views, posts: ig?.posts, likes: ig?.likes },
    { k: "facebook", name: "Facebook", v: fb?.views, posts: fb?.posts, likes: fb?.likes },
    { k: "tiktok", name: "TikTok", note: "not connected yet" },
    { k: "x", name: "X", note: "not connected yet" },
    { k: "linkedin", name: "LinkedIn", note: "not connected yet" },
  ];
  return (
    <Card
      title="all-time views · socials"
      className={s.span12}
      aside={<Status src={src} />}
      hint="Every post Meta returns for the account, added up (views as Meta counts them). TikTok, X and LinkedIn need their own stats access before they can be added."
    >
      <SetupNote src={src} />
      {t && !src?.data?.viewsKnown && (
        <p className={s.note}>
          Meta isn&apos;t sharing view counts with the Desk yet, so views show as —, not 0.
          {src?.data?.insightsError ? ` Meta says: "${src.data.insightsError}".` : ""} Fix: make a new Page token with the
          instagram_manage_insights and read_insights permissions and paste it as META_PAGE_TOKEN in Vercel.
        </p>
      )}
      {t && (
        <>
          <div className={s.miniStats}>
            <div>
              <span className={s.statMid}>{src?.data?.viewsKnown ? <Count value={views} /> : "—"}</span>
              <span className="muted">views, all time</span>
            </div>
            <div>
              <span className={s.statMid}>{src?.data?.viewsKnown ? <Count value={ig?.views || 0} /> : "—"}</span>
              <span className="muted">Instagram</span>
            </div>
            <div>
              <span className={s.statMid}>{src?.data?.viewsKnown ? <Count value={fb?.views || 0} /> : "—"}</span>
              <span className="muted">Facebook</span>
            </div>
            <div>
              <span className={s.statMid}><Count value={(ig?.posts || 0) + (fb?.posts || 0)} /></span>
              <span className="muted">posts counted</span>
            </div>
          </div>
          <ul className={s.allTime}>
            {rows.map((r) => (
              <li key={r.k}>
                <span className={s.platform}><SocialIcon k={r.k} size={20} /> {r.name}</span>
                {r.note ? (
                  <span className="muted">{r.note}</span>
                ) : (
                  <span>
                    <strong>{src?.data?.viewsKnown ? (r.v || 0).toLocaleString("en-ZA") : "—"}</strong> <span className="muted">views · {r.posts} posts · {(r.likes || 0).toLocaleString("en-ZA")} likes</span>
                  </span>
                )}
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

function PostsCard({ src, campaigns }: { src?: Source<MetaData>; campaigns: { key: string; n: number; briefs?: number }[] }) {
  const clicks = new Map(campaigns.map((c) => [c.key, c]));
  const posts = src?.data?.posts || [];
  return (
    <Card title="posts that work" className={s.span12} aside={<Status src={src} />} hint="Instagram & Facebook numbers from Meta; site visits and enquiries matched by the post's utm_campaign">
      <SetupNote src={src} />
      {src?.status === "live" && !posts.length && <p className={s.empty}>no posts found on the account.</p>}
      {posts.length > 0 && (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>post</th>
                <th>platform</th>
                <th className="num">views</th>
                <th className="num">reach</th>
                <th className="num">likes</th>
                <th className="num">comments</th>
                <th className="num">saves</th>
                <th className="num">shares</th>
                <th className="num">site visits</th>
                <th className="num">enquiries</th>
              </tr>
            </thead>
            <tbody>
              {posts.slice(0, 15).map((p) => {
                const c = p.campaign ? clicks.get(p.campaign) : undefined;
                const m = p.metrics;
                const v = (k: string) => (m[k] !== undefined ? m[k].toLocaleString("en-ZA") : "—");
                return (
                  <tr key={p.platform + p.id}>
                    <td className={s.postCell}>
                      <span className={s.thumbWrap}>
                        {p.thumb ? <img src={p.thumb} alt="" width={44} height={56} className={s.thumb} /> : <span className={s.thumb} />}
                        <span className={s.thumbBadge}>
                          <SocialIcon k={p.platform} size={18} />
                        </span>
                      </span>
                      <a href={p.permalink} target="_blank" rel="noreferrer">
                        <span className={s.postDate}>{new Date(p.at).toLocaleDateString("en-ZA", { day: "numeric", month: "short" })}</span>
                        {p.caption.split("\n")[0] || "(no caption)"}
                      </a>
                    </td>
                    <td>
                      <span className={s.platform}>
                        <SocialIcon k={p.platform} size={24} /> {p.platform === "instagram" ? "Instagram" : "Facebook"}
                      </span>
                    </td>
                    <td className="num">{v(p.platform === "facebook" ? "views" : "views")}</td>
                    <td className="num">{p.platform === "facebook" ? v("impressions_unique") : v("reach")}</td>
                    <td className="num">{p.platform === "facebook" ? v("reactions_by_type_total") : v("likes")}</td>
                    <td className="num">{v("comments")}</td>
                    <td className="num">{v("saved")}</td>
                    <td className="num">{v("shares")}</td>
                    <td className="num">{p.campaign ? (c?.n ?? 0) : "no link"}</td>
                    <td className="num">{p.campaign ? (c?.briefs ?? 0) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {posts.length > 0 && (
        // Phones: one card per post, every number visible without sideways scrolling.
        <ul className={s.cards}>
          {posts.slice(0, 15).map((p) => {
            const c = p.campaign ? clicks.get(p.campaign) : undefined;
            const m = p.metrics;
            const ig = p.platform === "instagram";
            const nums: [string, number | undefined][] = ig
              ? [["likes", m.likes], ["comments", m.comments], ["views", m.views], ["reach", m.reach]]
              : [["views", m.views], ["reach", m.impressions_unique], ["reactions", m.reactions_by_type_total]];
            const shown = nums.filter(([, v]) => v !== undefined) as [string, number][];
            return (
              <li key={p.platform + p.id} className={s.postCard}>
                <a href={p.permalink} target="_blank" rel="noreferrer" className={s.postCardHead}>
                  <span className={s.thumbWrap}>
                    {p.thumb ? <img src={p.thumb} alt="" width={44} height={56} className={s.thumb} /> : <span className={s.thumb} />}
                    <span className={s.thumbBadge}>
                      <SocialIcon k={p.platform} size={18} />
                    </span>
                  </span>
                  <span className={s.postCardText}>
                    <span className={s.postDate}>
                      {new Date(p.at).toLocaleDateString("en-ZA", { day: "numeric", month: "short" })} · {ig ? "Instagram" : "Facebook"}
                    </span>
                    <span className={s.postCaption}>{p.caption.split("\n")[0] || "(no caption)"}</span>
                  </span>
                </a>
                <dl className={s.metrics}>
                  {shown.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd className="num">{v.toLocaleString("en-ZA")}</dd>
                    </div>
                  ))}
                  <div>
                    <dt>site visits</dt>
                    <dd className="num">{p.campaign ? (c?.n ?? 0) : "no link"}</dd>
                  </div>
                  {p.campaign && (
                    <div>
                      <dt>enquiries</dt>
                      <dd className="num">{c?.briefs ?? 0}</dd>
                    </div>
                  )}
                </dl>
                {!shown.length && <p className={s.cardNote}>Meta doesn't share this post's views or reactions with the Desk's token.</p>}
              </li>
            );
          })}
        </ul>
      )}
      <p className={s.note}>
        TikTok, X and LinkedIn: their numbers aren't available to the Desk (their APIs need app approvals; Buffer doesn't pass stats on). Their clicks still show
        above under sources and campaigns.
      </p>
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
    ["Instagram & Facebook", sources?.meta.status || "loading", sources?.meta.note || "post numbers from Meta"],
    ["Lead sheet", sources?.leads.status || "loading", sources?.leads.note || "enquiries from the sheet"],
    ["Google Search Console", sources?.search.status || "loading", sources?.search.note || "searches and clicks"],
    ["PageSpeed", sources?.speed.status || "loading", sources?.speed.note || "daily speed test"],
    ["TikTok, X, LinkedIn", "not available", "their stats need platform app approvals; clicks still count via tracked links"],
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
