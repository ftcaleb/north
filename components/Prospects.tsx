"use client";

import { useCallback, useEffect, useState } from "react";
import type { ProspectRow } from "@/lib/prospects/types";
import { Card, SocialIcon } from "./bits";
import s from "./desk.module.css";

type Counts = { total: number; checked: number; shortlisted: number; nosite: number; waiting: number };
type View = "shortlist" | "all" | "nosite";
const VIEWS: [View, string][] = [
  ["shortlist", "shortlist"],
  ["nosite", "no website"],
  ["all", "everyone"],
];

/** Prospects (12 Dec 2026): businesses the finder found, what the site check saw, and the score with its reasons. */
export function ProspectsCard() {
  const [view, setView] = useState<View>("shortlist");
  const [rows, setRows] = useState<ProspectRow[] | null>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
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
        setCounts(j.counts);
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

  const post = async (body: object, label: string) => {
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
      load();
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

  return (
    <Card
      title="prospects"
      className={s.span12}
      aside={
        <span className={s.postsAside}>
          <span className={s.seg} role="group" aria-label="which prospects">
            {VIEWS.map(([v, label]) => (
              <button key={v} className={view === v ? s.segOn : s.segBtn} onClick={() => setView(v)} aria-pressed={view === v}>
                {label}
              </button>
            ))}
          </span>
        </span>
      }
      hint="Businesses we could help. Each website is checked (speed on phones, padlock, mobile layout, enquiry form, dates) and scored 0 to 10 with the reasons shown; 7 and up is the shortlist. Nothing is sent from here yet."
    >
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
      {rows && !rows.length && !err && <p className={s.empty}>{view === "shortlist" ? "nobody on the shortlist yet." : "nothing here yet."}</p>}
      {rows && rows.length > 0 && (
        <ul className={s.pieces}>
          {rows.map((p) => {
            const isOpen = open === p.id;
            const a = p.audit;
            return (
              <li key={p.id} className={s.prosItem}>
                <button className={s.prosHead} onClick={() => setOpen(isOpen ? null : p.id)} aria-expanded={isOpen}>
                  <span className={p.score !== null && p.score >= 7 ? `${s.prosScore} ${s.prosScoreHot}` : s.prosScore}>{p.score ?? "–"}</span>
                  <span className={s.pieceText}>
                    <strong className={s.prosName}>{p.name}</strong>
                    <span className={s.postDate}>
                      {[p.sector, p.city, p.domain || (p.instagram ? `@${p.instagram}` : "no website")].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className={s.prosReason}>{p.checked_at ? p.reasons[0] || "nothing to fix found" : "waiting to be checked"}</span>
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
                    {p.reasons.length > 0 && (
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
                      {p.whatsapp && (
                        <div>
                          <dt>WhatsApp</dt>
                          <dd>{p.whatsapp}</dd>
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
                    <div className={s.prosActions}>
                      {p.status !== "shortlisted" && (
                        <button className={s.moreBtn} onClick={() => post({ action: "status", id: p.id, status: "shortlisted" }, "status")}>
                          put on shortlist
                        </button>
                      )}
                      <button className={s.moreBtn} onClick={() => post({ action: "status", id: p.id, status: "later" }, "status")}>
                        later
                      </button>
                      <button className={s.moreBtn} onClick={() => post({ action: "status", id: p.id, status: "not_fit" }, "status")}>
                        not a fit
                      </button>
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
