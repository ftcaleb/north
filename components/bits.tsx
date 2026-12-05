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
  const W = 760;
  const H = 220;
  const P = { l: 36, r: 12, t: 14, b: 26 };
  const max = Math.max(4, ...points.map((p) => Math.max(p.pv, p.uv)));
  const nice = Math.ceil(max / 4) * 4;
  const x = (i: number) => P.l + (i * (W - P.l - P.r)) / Math.max(1, points.length - 1);
  const y = (v: number) => P.t + (H - P.t - P.b) * (1 - v / nice);
  const path = (k: "pv" | "uv") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(" ");
  const area = `${path("pv")} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const step = Math.ceil(points.length / 8);
  return (
    <figure className={s.chart}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="visits and visitors over time" preserveAspectRatio="none">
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
