"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import s from "./desk.module.css";

/** A number that counts to its new value (eased, about half a second). Respects reduced motion. */
export function Count({ value, format = (n) => Math.round(n).toLocaleString("en-ZA") }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      from.current = value;
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 550);
      const e = 1 - Math.pow(1 - k, 4);
      setShown(start + (value - start) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className="num">{format(shown)}</span>;
}

export function Card({ title, aside, children, className = "", hint }: { title: string; aside?: ReactNode; children: ReactNode; className?: string; hint?: string }) {
  return (
    <section className={`glass ${s.card} ${className}`} aria-label={title}>
      <header className={s.cardHead}>
        <h2 className={s.cardTitle} title={hint}>
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function Delta({ now, before }: { now: number; before: number }) {
  if (!before && !now) return <span className={s.flat}>no change</span>;
  if (!before) return <span className={s.up}>new today</span>;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return <span className={s.flat}>same as yesterday</span>;
  return <span className={pct > 0 ? s.up : s.down}>{pct > 0 ? "▲" : "▼"} {Math.abs(pct)}% vs yesterday</span>;
}

/** A ranked list with soft bars. `briefs` shows the enquiries that came from the same row, when known. */
export function BarList({ rows, empty, label = (k) => k, total }: { rows: { key: string; n: number; briefs?: number }[]; empty: string; label?: (k: string) => ReactNode; total?: number }) {
  if (!rows.length) return <p className={s.empty}>{empty}</p>;
  const max = Math.max(...rows.map((r) => r.n), 1);
  const sum = total ?? rows.reduce((a, r) => a + r.n, 0);
  return (
    <ul className={s.bars}>
      {rows.map((r) => (
        <li key={r.key} className={s.bar}>
          <span className={s.barFill} style={{ width: `${(r.n / max) * 100}%` }} aria-hidden />
          <span className={s.barKey}>{label(r.key)}</span>
          <span className={`${s.barN} num`}>
            {r.n.toLocaleString("en-ZA")}
            <span className="muted"> · {sum ? Math.round((r.n / sum) * 100) : 0}%</span>
            {r.briefs !== undefined && r.briefs > 0 && <span className={s.briefTag}> {r.briefs} enquir{r.briefs === 1 ? "y" : "ies"}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Visits and visitors as two soft lines with an area under the visits. Pure SVG, with a table for screen readers. */
export function LineChart({ points }: { points: { label: string; pv: number; uv: number }[] }) {
  // Drawn at the box's real width (6 Dec 2026: a fixed 760-wide drawing squeezed onto a phone made the labels ~5px).
  const box = useRef<HTMLElement>(null);
  const [W, setW] = useState(760);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = W < 560 ? 200 : 220;
  const P = { l: 36, r: 12, t: 14, b: 26 };
  const max = Math.max(4, ...points.map((p) => Math.max(p.pv, p.uv)));
  const nice = Math.ceil(max / 4) * 4;
  const x = (i: number) => P.l + (i * (W - P.l - P.r)) / Math.max(1, points.length - 1);
  const y = (v: number) => P.t + (H - P.t - P.b) * (1 - v / nice);
  const path = (k: "pv" | "uv") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(" ");
  const area = `${path("pv")} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const step = Math.ceil(points.length / (W < 560 ? 4 : 8));
  return (
    <figure className={s.chart} ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ height: H }} role="img" aria-label="visits and visitors over time">
        <defs>
          <linearGradient id="fillPv" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#edeef0" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#edeef0" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={P.l} x2={W - P.r} y1={y(nice * f)} y2={y(nice * f)} stroke="rgba(235,240,250,.08)" />
            <text x={P.l - 8} y={y(nice * f) + 4} textAnchor="end" className={s.axis}>
              {Math.round(nice * f)}
            </text>
          </g>
        ))}
        {points.length > 1 && <path d={area} fill="url(#fillPv)" />}
        <path d={path("pv")} fill="none" stroke="#edeef0" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <path d={path("uv")} fill="none" stroke="#a9acb2" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        {points.map((p, i) =>
          i % step === 0 || i === points.length - 1 ? (
            <text key={p.label} x={x(i)} y={H - 6} textAnchor="middle" className={s.axis}>
              {p.label}
            </text>
          ) : null,
        )}
      </svg>
      <figcaption className={s.legend}>
        <span><i className={s.keyPv} /> visits</span>
        <span><i className={s.keyUv} /> visitors</span>
      </figcaption>
      <table className="sr-only">
        <tbody>
          {points.map((p) => (
            <tr key={p.label}>
              <th>{p.label}</th>
              <td>{p.pv} visits</td>
              <td>{p.uv} visitors</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export function flag(cc: string): string {
  if (!/^[A-Z]{2}$/.test(cc)) return "🌐";
  return String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

const regionNames = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
export function countryName(cc: string): string {
  try {
    return (regionNames?.of(cc) as string) || cc;
  } catch {
    return cc;
  }
}

export function ago(ms: number, now: number): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

/** Small round platform badges (drawn here, no outside files). Unknown keys get a plain globe. */
const SOCIAL: Record<string, { bg: string; name: string; d: string; fill?: boolean }> = {
  instagram: {
    name: "Instagram",
    bg: "linear-gradient(45deg, #f9ce34 0%, #ee2a7b 45%, #6228d7 100%)",
    d: "M7.5 4h9A3.5 3.5 0 0 1 20 7.5v9a3.5 3.5 0 0 1-3.5 3.5h-9A3.5 3.5 0 0 1 4 16.5v-9A3.5 3.5 0 0 1 7.5 4Zm4.5 4.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6ZM16.9 6.6h.01",
  },
  facebook: { name: "Facebook", bg: "#1877f2", fill: true, d: "M13.4 21v-7.2h2.4l.4-2.9h-2.8V9.1c0-.8.2-1.4 1.4-1.4h1.5V5.1a19 19 0 0 0-2.2-.1c-2.2 0-3.7 1.3-3.7 3.8v2.1H8v2.9h2.4V21h3Z" },
  linkedin: { name: "LinkedIn", bg: "#0a66c2", fill: true, d: "M6.5 9.5h2.7V18H6.5V9.5Zm1.35-4.2a1.55 1.55 0 1 1 0 3.1 1.55 1.55 0 0 1 0-3.1ZM10.9 9.5h2.6v1.2c.4-.7 1.3-1.4 2.6-1.4 2.8 0 3.3 1.8 3.3 4.2V18h-2.7v-4c0-1 0-2.2-1.3-2.2s-1.6 1-1.6 2.1V18h-2.7V9.5Z" },
  x: { name: "X", bg: "#000", fill: true, d: "M16.9 4.5h2.6l-5.7 6.5 6.7 8.5h-5.2l-4.1-5.3-4.7 5.3H3.9l6.1-7L3.6 4.5h5.3l3.7 4.9 4.3-4.9Zm-.9 13.5h1.4L8.3 5.9H6.8L16 18Z" },
  tiktok: { name: "TikTok", bg: "#000", fill: true, d: "M16.6 5.8A4.3 4.3 0 0 1 15.5 3h-3v12.1a2.6 2.6 0 1 1-2.6-2.6c.3 0 .5 0 .8.1V9.5a5.6 5.6 0 1 0 4.8 5.6V9a7.2 7.2 0 0 0 4.2 1.3v-3a4.2 4.2 0 0 1-3.1-1.5Z" },
  google: { name: "Google", bg: "#fff", fill: true, d: "M20.6 12.2c0-.6-.1-1.2-.2-1.8H12v3.4h4.8a4.1 4.1 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.5ZM12 21c2.4 0 4.5-.8 5.9-2.2L15 16.5c-.8.5-1.8.9-3 .9-2.3 0-4.3-1.6-5-3.7H4v2.3A9 9 0 0 0 12 21ZM7 13.7a5.4 5.4 0 0 1 0-3.4V8H4a9 9 0 0 0 0 8l3-2.3ZM12 6.6c1.3 0 2.5.5 3.4 1.3l2.6-2.6A9 9 0 0 0 4 8l3 2.3c.7-2.1 2.7-3.7 5-3.7Z" },
  threads: { name: "Threads", bg: "#000", fill: true, d: "M15.9 11.2c-.1-2.2-1.4-3.4-3.6-3.4-1.3 0-2.4.6-3 1.6l1.2.8c.4-.7 1.1-.9 1.8-.9.9 0 1.6.3 1.9 1.2-.6-.1-1.2-.1-1.9-.1-2 .1-3.3 1.3-3.2 2.8.1 1.6 1.5 2.5 3.2 2.4 2.2-.1 3.1-1.7 3.3-3.4.6.4 1 1 1.1 1.8.2 1.4-.9 3.4-4.4 3.4-3.2 0-5-2-5-5.7 0-3.6 1.8-5.6 5-5.6 2.4 0 4 1.1 4.6 3.2l1.4-.4C18 6 16 4.6 13 4.6 9 4.6 6.4 7.3 6.4 11.9c0 4.7 2.6 7.3 6.6 7.3 3.9 0 6-2.3 5.7-5-.1-1.3-1-2.5-2.8-3Zm-3.3 3.6c-.9 0-1.6-.4-1.6-1.1 0-.6.6-1.3 2-1.4h1.4c-.1 1.4-.8 2.5-1.8 2.5Z" },
  direct: { name: "Direct / apps", bg: "rgba(237,238,240,.14)", d: "M7 17 17 7M9 7h8v8" },
};
const SOCIAL_ALIAS: Record<string, string> = { "facebook.com": "facebook", "instagram.com": "instagram", "linkedin.com": "linkedin", "x.com": "x", "twitter.com": "x", "tiktok.com": "tiktok", "google.com": "google" };
export function socialKey(k: string): string | undefined {
  const key = SOCIAL_ALIAS[k] || k;
  return SOCIAL[key] ? key : undefined;
}

export function SocialIcon({ k, size = 22 }: { k: string; size?: number }) {
  const key = socialKey(k);
  const it = key ? SOCIAL[key] : undefined;
  const glyph = key === "google" ? "#4285f4" : "#fff";
  return (
    <span
      title={it?.name || k}
      aria-hidden
      style={{
        width: size, height: size, borderRadius: "50%", flex: "none", display: "inline-grid", placeItems: "center",
        background: it?.bg || "rgba(237,238,240,.14)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,.14)", verticalAlign: "middle",
      }}
    >
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill={it?.fill ? glyph : "none"} stroke={it?.fill ? "none" : "#fff"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {it ? <path d={it.d} /> : <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-9 9h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3Z" />}
      </svg>
    </span>
  );
}
