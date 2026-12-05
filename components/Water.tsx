import type { CSSProperties } from "react";
import s from "./water.module.css";

/**
 * The underwater room from northtech.africa, as a still-but-alive background: the hero poster with a slow drift and
 * a water wobble, three light shafts, caustic webs on the floor and rising bubbles. Ported from the-studio's
 * components/ui/Poster.tsx and water.ts (CSS + SVG only, no WebGL). Reduced motion holds it still.
 */

// the-studio's seeded generator (seed 3), so the bubbles sit where the site puts them.
const bubbles = (() => {
  let seed = 3;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280), seed / 233280);
  return Array.from({ length: 18 }, () => ({
    x: Math.round(40 + rnd() * 1360) / 1440,
    size: Math.round(6 + rnd() * rnd() * 34),
    duration: Number((9 + rnd() * 12).toFixed(1)),
    delay: Number((-rnd() * 20).toFixed(1)),
  }));
})();

const shafts = [
  { x: 120, w: 220, rotate: 18, delay: 0, g: "linear-gradient(180deg,rgba(235,240,255,.9),rgba(235,240,255,0) 80%)" },
  { x: 520, w: 140, rotate: 14, delay: -3, g: "linear-gradient(180deg,rgba(240,244,255,.8),rgba(235,240,255,0) 75%)" },
  { x: 980, w: 260, rotate: 10, delay: -6, g: "linear-gradient(180deg,rgba(235,240,255,.7),rgba(235,240,255,0) 70%)" },
];
const px = (n: number) => `${((n / 1440) * 100).toFixed(3)}%`;

export function Water() {
  return (
    <div className={s.layer} aria-hidden>
      <svg width="0" height="0" className={s.defs}>
        <filter id="nt-water" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.006 0.011" numOctaves={2} seed={4}>
            <animate attributeName="baseFrequency" dur="14s" values="0.006 0.011;0.008 0.014;0.006 0.011" repeatCount="indefinite" />
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" scale={14} xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="nt-caust" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="turbulence" baseFrequency="0.011 0.03" numOctaves={2} seed={9}>
            <animate attributeName="baseFrequency" dur="11s" values="0.011 0.03;0.013 0.026;0.011 0.03" repeatCount="indefinite" />
          </feTurbulence>
          <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -7 0 0 0 1.05" />
        </filter>
      </svg>
      <div className={s.scene}>
        <picture>
          <source media="(max-width: 640px) and (orientation: portrait)" type="image/avif" srcSet="/posters/mobile.avif 390w, /posters/mobile@2x.avif 780w" sizes="100vw" />
          <source type="image/avif" srcSet="/posters/hero.avif 1440w, /posters/hero@2x.avif 2880w" sizes="max(100vw, 160svh)" />
          <img className={s.image} src="/posters/hero.avif" alt="" width={1440} height={900} decoding="async" fetchPriority="high" />
        </picture>
      </div>
      {shafts.map((sh) => (
        <div
          key={sh.x}
          className={s.shaft}
          style={{ left: px(sh.x), width: px(sh.w), transform: `rotate(${sh.rotate}deg)`, animationDelay: `${sh.delay}s`, background: sh.g }}
        />
      ))}
      <svg className={s.caustic}>
        <rect width="100%" height="100%" filter="url(#nt-caust)" />
      </svg>
      {bubbles.map((b, i) => (
        <span
          key={i}
          className={s.bubble}
          style={{ left: `${(b.x * 100).toFixed(3)}%`, width: b.size, height: b.size, animationDuration: `${b.duration}s`, animationDelay: `${b.delay}s` } as CSSProperties}
        />
      ))}
      <div className={s.vignette} />
    </div>
  );
}
