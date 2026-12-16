"use client";

import { useCallback, useEffect, useState } from "react";
import type { ProspectRow } from "@/lib/prospects/types";
import { Card, SocialIcon } from "./bits";
import { useConfirm } from "./Confirm";
import s from "./desk.module.css";

type Counts = { total: number; checked: number; shortlisted: number; nosite: number; waiting: number };
type Sending = { mode: "off" | "test" | "on"; cap: number; pauseFrom: string; pauseUntil: string };
type View = "shortlist" | "dms" | "nosite" | "contacted" | "all";
type Preview = { email: { subject: string; text: string }; dm: string; whatsapp: string | null };
const VIEWS: [View, string][] = [
  ["shortlist", "shortlist"],
  ["dms", "DM queue"],
  ["nosite", "no website"],
  ["contacted", "contacted"],
  ["all", "everyone"],
];
const HIDE_REASON = /^(Target sector|In Gauteng|No email, phone)/;

/** Prospects (12 Dec 2026): hot leads to call, the sending switch, and every business found, checked and scored. */
export function ProspectsCard() {
  const [view, setView] = useState<View>("shortlist");
  const [rows, setRows] = useState<ProspectRow[] | null>(null);
  const [hot, setHot] = useState<ProspectRow[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [sending, setSending] = useState<Sending | null>(null);
  const [commentAuto, setCommentAuto] = useState(false);
  const [today, setToday] = useState(0);
  const [hasBooking, setHasBooking] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [preview, setPreview] = useState<Record<number, Preview>>({});
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const [sector, setSector] = useState("");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/prospects?view=${view}`, { cache: "no-store" });
      if (r.status === 401) return location.assign("/login");
      const j = await r.json();
      if (j.ok) {
        setRows(j.rows);
        setHot(j.hot || []);
        setCounts(j.counts);
        setSending(j.sending);
        setCommentAuto(!!j.commentDm?.auto);
        setToday(j.sentToday || 0);
        setHasBooking(!!j.booking);
        setErr(null);
      } else setErr(j.error || "couldn't load prospects");
    } catch {
      setErr("couldn't reach the Desk");
    }
  }, [view]);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  const post = async (body: object, label: string, reload = true) => {
    setBusy(label);
    setMsg(null);
    try {
      const r = await fetch("/api/prospects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!j.ok) setMsg(j.error || "that didn't work");
      return j;
    } catch {
      setMsg("couldn't reach the Desk");
      return null;
    } finally {
      setBusy(null);
      if (reload) load();
    }
  };

  const add = async () => {
    const j = await post({ action: "add", text, sector, city }, "add");
    if (j?.ok) {
      setMsg(`${j.added} added${j.duplicate ? `, ${j.duplicate} already in the list` : ""}${j.blocked ? `, ${j.blocked} on the do-not-contact list` : ""}${j.invalid ? `, ${j.invalid} lines not understood` : ""}. They're checked a few at a time.`);
      setText("");
      setAdding(false);
    }
  };
  const check = async () => {
    const j = await post({ action: "check" }, "check");
    if (j?.ok) setMsg(`${j.checked} checked, ${j.shortlisted} made the shortlist, ${j.left} still waiting.`);
  };
  const loadPreview = async (id: number) => {
    const j = await post({ action: "preview", id }, `preview-${id}`, false);
    if (j?.ok) setPreview((p) => ({ ...p, [id]: { email: j.email, dm: j.dm, whatsapp: j.whatsapp } }));
  };
  const copyAndOpen = async (p: ProspectRow) => {
    const pv = preview[p.id];
    if (!pv) return;
    try {
      await navigator.clipboard.writeText(pv.dm);
      setMsg("Message copied. Paste it in the Instagram chat that just opened, send it, then press \"I sent it\".");
    } catch {
      setMsg("Couldn't copy automatically: select the message above and copy it.");
    }
    window.open(`https://ig.me/m/${encodeURIComponent(p.instagram)}`, "_blank", "noopener");
  };
  const [confirmBox, ask] = useConfirm();
  const setMode = async (mode: Sending["mode"]) => {
    if (mode === "on") {
      const yes = await ask({
        title: "Start sending first emails?",
        body: `The Desk will email businesses on the shortlist by itself, up to ${sending?.cap ?? "the daily"} a day, on weekdays from 9 to 4. Each business gets one email at most, and you can switch this off at any time.`,
        ok: "Start sending",
        cancel: "Not yet",
      });
      if (!yes) return;
    }
    post({ action: "settings", sending: { mode } }, "mode");
  };

  const now = Date.now();
  const callable = hot.filter((h) => !(h.call_attempts && h.updated_at && now - Date.parse(h.updated_at) < 20 * 3600_000));
  const paused = sending && sending.pauseFrom && sending.pauseUntil && new Date(now + 2 * 3600_000).toISOString().slice(0, 10) >= sending.pauseFrom && new Date(now + 2 * 3600_000).toISOString().slice(0, 10) <= sending.pauseUntil;

  return (
    <Card
      title="prospects"
      className={s.span12}
      aside={
        <span className={s.seg} role="group" aria-label="which prospects">
          {VIEWS.map(([v, label]) => (
            <button key={v} className={view === v ? s.segOn : s.segBtn} onClick={() => setView(v)} aria-pressed={view === v}>
              {label}
            </button>
          ))}
        </span>
      }
      hint="Businesses we could help. Each website is checked and scored 0 to 10 with the reasons shown; 7 and up is the shortlist. First emails go out by themselves only when sending is switched on. Anyone who replies with interest shows up at the top as a call card, and you get an email."
    >
      <span id="prospects" />
      {confirmBox}
      {callable.length > 0 && (
        <section className={s.callList} aria-label="hot leads to call">
          {callable.map((h) => {
            const top = (h.reasons || []).filter((r) => !HIDE_REASON.test(r)).slice(0, 3);
            const tel = h.phone || h.whatsapp;
            return (
              <article key={h.id} className={s.callCard}>
                <header className={s.callHead}>
                  <strong>Call {h.name}</strong>
                  <span className={s.postDate}>{h.replied_at ? `replied ${new Date(h.replied_at).toLocaleString("en-ZA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}{h.call_attempts ? ` · tried ${h.call_attempts}×` : ""}</span>
                </header>
                {h.last_reply && <blockquote className={s.callQuote}>{h.last_reply}</blockquote>}
                {top.length > 0 && (
                  <ul className={s.prosReasons}>
                    {top.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                )}
                <p className={s.callOffer}>{h.domain ? `Offer: fix the points above and make ${h.domain} quick on phones, with enquiries landing on WhatsApp.` : `Offer: a simple, fast site for ${h.name} with an enquiry form that reaches them on WhatsApp.`}</p>
                <div className={s.prosActions}>
                  {tel ? (
                    <a className={s.segOn} href={`tel:${tel}`}>
                      call {tel}
                    </a>
                  ) : (
                    <span className={s.note}>No number found: reply in the email thread or DM.</span>
                  )}
                  <button className={s.moreBtn} onClick={() => post({ action: "call", id: h.id, outcome: "interested" }, "call")}>
                    interested, meeting set
                  </button>
                  <button className={s.moreBtn} onClick={() => post({ action: "call", id: h.id, outcome: "no_answer" }, "call")}>
                    no answer
                  </button>
                  <button className={s.moreBtn} onClick={() => post({ action: "call", id: h.id, outcome: "not_fit" }, "call")}>
                    not a fit
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {sending && (
        <div className={s.sendBar}>
          <span className={s.sendLabel}>first emails</span>
          <span className={s.seg} role="group" aria-label="sending">
            {(["off", "test", "on"] as const).map((m) => (
              <button key={m} className={sending.mode === m ? s.segOn : s.segBtn} onClick={() => setMode(m)} aria-pressed={sending.mode === m} disabled={busy === "mode"}>
                {m === "off" ? "off" : m === "test" ? "test (5 a day)" : "on"}
              </button>
            ))}
          </span>
          {sending.mode === "on" && (
            <label className={s.sendCap}>
              up to{" "}
              <select value={sending.cap} onChange={(e) => post({ action: "settings", sending: { cap: Number(e.target.value) } }, "cap")}>
                {[5, 10, 15, 20, 25, 30].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>{" "}
              a day
            </label>
          )}
          <span className={s.postDate}>
            {today} sent today{paused ? ` · paused ${sending.pauseFrom} to ${sending.pauseUntil}` : " · weekdays 9 to 4"}
            {!hasBooking ? " · no booking link set yet" : ""}
          </span>
          <label className={s.sendCap} title="When someone comments the keyword (SITE) on our Instagram posts, they get one automatic DM asking for their website.">
            <input type="checkbox" checked={commentAuto} onChange={(e) => post({ action: "settings", commentDm: { auto: e.target.checked } }, "cdm")} /> auto-DM on &ldquo;SITE&rdquo; comments
          </label>
        </div>
      )}

      {counts && (
        <p className={s.piecesSum}>
          <span className="num">{counts.total}</span> found · <span className="num">{counts.checked}</span> checked · <span className="num">{counts.shortlisted}</span> on the shortlist ·{" "}
          <span className="num">{counts.nosite}</span> with no website{counts.waiting ? <> · <span className="num">{counts.waiting}</span> waiting to be checked</> : null}
        </p>
      )}
      {err && <p className={s.note}>{err}</p>}
      {msg && <p className={s.note}>{msg}</p>}
      <div className={s.prosActions}>
        <button className={s.moreBtn} onClick={() => setAdding(!adding)} aria-expanded={adding}>
          {adding ? "close" : "add businesses"}
        </button>
        {!!counts?.waiting && (
          <button className={s.moreBtn} onClick={check} disabled={busy === "check"}>
            {busy === "check" ? "checking… (up to a minute)" : "check the next 3 now"}
          </button>
        )}
      </div>
      {adding && (
        <div className={s.prosAdd}>
          <label className={s.prosLabel}>
            One per line: a website, an Instagram @username, or &ldquo;Name, phone&rdquo;
            <textarea className={s.prosText} rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={"sandtonacademy.co.za\n@fourways_dental\nMo's Logistics, 011 555 1234"} />
          </label>
          <div className={s.prosRow}>
            <input className={s.prosInput} value={sector} onChange={(e) => setSector(e.target.value)} placeholder="sector, e.g. estate agent" aria-label="sector" />
            <input className={s.prosInput} value={city} onChange={(e) => setCity(e.target.value)} placeholder="area, e.g. Randburg" aria-label="area" />
            <button className={s.segOn} onClick={add} disabled={!text.trim() || busy === "add"}>
              {busy === "add" ? "adding…" : "add"}
            </button>
          </div>
        </div>
      )}
      {rows && !rows.length && !err && <p className={s.empty}>{view === "shortlist" ? "nobody on the shortlist yet." : view === "dms" ? "no one to DM right now." : "nothing here yet."}</p>}
      {rows && rows.length > 0 && (
        <ul className={s.pieces}>
          {rows.map((p) => {
            const isOpen = open === p.id;
            const a = p.audit;
            const pv = preview[p.id];
            return (
              <li key={p.id} className={s.prosItem}>
                <button
                  className={s.prosHead}
                  onClick={() => {
                    setOpen(isOpen ? null : p.id);
                    if (!isOpen && !pv && p.checked_at) loadPreview(p.id);
                  }}
                  aria-expanded={isOpen}
                >
                  <span className={p.score !== null && p.score >= 7 ? `${s.prosScore} ${s.prosScoreHot}` : s.prosScore}>{p.score ?? "–"}</span>
                  <span className={s.pieceText}>
                    <strong className={s.prosName}>{p.name}</strong>
                    <span className={s.postDate}>{[p.sector, p.city, p.domain || (p.instagram ? `@${p.instagram}` : "no website")].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className={s.prosReason}>
                    {view === "contacted"
                      ? `${p.status}${p.heat ? ` · ${p.heat}` : ""}${p.clicks ? ` · opened ${p.clicks} page${p.clicks === 1 ? "" : "s"}` : ""}`
                      : p.checked_at
                        ? (p.reasons || []).find((r) => !HIDE_REASON.test(r)) || "nothing to fix found"
                        : "waiting to be checked"}
                  </span>
                  <span className={s.prosContacts} aria-label="ways to reach them">
                    {p.email && <span title={p.email}>email</span>}
                    {p.phone && <span title={p.phone}>phone</span>}
                    {p.whatsapp && <span title={p.whatsapp}>WhatsApp</span>}
                    {p.instagram && (
                      <span title={`@${p.instagram}`}>
                        <SocialIcon k="instagram" size={14} />
                      </span>
                    )}
                  </span>
                </button>
                {isOpen && (
                  <div className={s.prosBody}>
                    {p.reasons?.length > 0 && (
                      <ul className={s.prosReasons}>
                        {p.reasons.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    )}
                    <dl className={s.prosFacts}>
                      {p.website && (
                        <div>
                          <dt>website</dt>
                          <dd>
                            <a href={p.website} target="_blank" rel="noreferrer">
                              {p.domain} ↗
                            </a>
                          </dd>
                        </div>
                      )}
                      {p.email && (
                        <div>
                          <dt>email</dt>
                          <dd>{p.email}</dd>
                        </div>
                      )}
                      {p.phone && (
                        <div>
                          <dt>phone</dt>
                          <dd>
                            <a href={`tel:${p.phone}`}>{p.phone}</a>
                          </dd>
                        </div>
                      )}
                      {p.instagram && (
                        <div>
                          <dt>Instagram</dt>
                          <dd>
                            <a href={`https://www.instagram.com/${p.instagram}/`} target="_blank" rel="noreferrer">
                              @{p.instagram} ↗
                            </a>
                            {a?.instagramProfile?.followers !== undefined ? ` · ${a.instagramProfile.followers.toLocaleString("en-ZA")} followers` : ""}
                          </dd>
                        </div>
                      )}
                      {a?.mobileScore !== undefined && (
                        <div>
                          <dt>speed on phones</dt>
                          <dd>
                            {a.mobileScore}/100{a.lcpMs ? ` · main content in ${(a.lcpMs / 1000).toFixed(1)} s` : ""}
                          </dd>
                        </div>
                      )}
                      <div>
                        <dt>found by</dt>
                        <dd>
                          {p.source}
                          {p.source_url ? (
                            <>
                              {" · "}
                              <a href={p.source_url} target="_blank" rel="noreferrer">
                                where ↗
                              </a>
                            </>
                          ) : null}
                        </dd>
                      </div>
                    </dl>
                    {p.notes && <p className={s.note}>{p.notes}</p>}
                    {pv && (
                      <div className={s.prosPreview}>
                        <p className={s.sendLabel}>first email{p.email ? ` to ${p.email}` : " (no email address found)"}</p>
                        <p className={s.prosSubject}>{pv.email.subject}</p>
                        <pre className={s.prosMail}>{pv.email.text}</pre>
                        {(p.instagram || p.whatsapp) && (
                          <>
                            <p className={s.sendLabel}>DM</p>
                            <pre className={s.prosMail}>{pv.dm}</pre>
                          </>
                        )}
                      </div>
                    )}
                    <div className={s.prosActions}>
                      {pv && (
                        <button className={s.moreBtn} onClick={() => post({ action: "test", id: p.id }, `test-${p.id}`).then((j) => j?.ok && setMsg("Test sent to your own inbox."))} disabled={busy === `test-${p.id}`}>
                          {busy === `test-${p.id}` ? "sending…" : "email me a test"}
                        </button>
                      )}
                      {pv && p.instagram && p.status === "shortlisted" && (
                        <button className={s.segOn} onClick={() => copyAndOpen(p)}>
                          copy and open Instagram DM
                        </button>
                      )}
                      {pv?.whatsapp && p.status === "shortlisted" && (
                        <a className={s.segOn} href={pv.whatsapp} target="_blank" rel="noreferrer">
                          open WhatsApp with the message
                        </a>
                      )}
                      {(p.instagram || p.whatsapp) && p.status === "shortlisted" && (
                        <button className={s.moreBtn} onClick={() => post({ action: "dm_sent", id: p.id, channel: p.instagram ? "instagram" : "whatsapp" }, "dm")}>
                          I sent it
                        </button>
                      )}
                      {p.status !== "shortlisted" && !["sent", "replied", "meeting", "won", "do_not_contact"].includes(p.status) && (
                        <button className={s.moreBtn} onClick={() => post({ action: "status", id: p.id, status: "shortlisted" }, "status")}>
                          put on shortlist
                        </button>
                      )}
                      {!["do_not_contact", "won"].includes(p.status) && (
                        <>
                          <button className={s.moreBtn} onClick={() => post({ action: "status", id: p.id, status: "later" }, "status")}>
                            later
                          </button>
                          <button className={s.moreBtn} onClick={() => post({ action: "status", id: p.id, status: "not_fit" }, "status")}>
                            not a fit
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
