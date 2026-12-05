"use client";

import { useEffect, useRef, useState } from "react";
import s from "./caustic.module.css";

/**
 * The light from northtech.africa's footer (the-studio: components/ui/HouseClose.tsx → components/graphics/specimens/
 * caustic.ts, glsl.ts COMMON and scene/glsl.ts CAUSTIC_GLSL): the room's caustic, pearl and slate on lit graphite,
 * brighter under the pointer. The shader is copied as is; this file only runs it (one WebGL2 triangle, no buffers).
 * Until it draws, and with reduced motion or no WebGL2, the site's own still of it shows.
 */

const COMMON = /* glsl */ `
uniform float uTime;
uniform vec2 uRes;
uniform vec3 uPointer;
uniform float uProgress;
uniform vec4 uRipple[4];
uniform float uStep;

const float TAU = 6.28318530718;
const vec3 GROUND = vec3(0.282, 0.290, 0.318);
const vec3 SHADE = vec3(0.200, 0.212, 0.243);
const vec3 PEARL = vec3(0.957, 0.961, 0.973);
const vec3 SLATE = vec3(0.561, 0.663, 0.722);
const vec3 AQUA = vec3(0.804, 0.922, 0.933);

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}
vec3 film(float x) {
  vec3 c[5] = vec3[5](
    vec3(0.992, 0.953, 0.906),
    vec3(0.965, 0.843, 0.878),
    vec3(0.914, 0.886, 0.984),
    vec3(0.812, 0.890, 0.957),
    vec3(0.843, 0.914, 0.859)
  );
  float f = fract(x) * 5.0;
  int i = int(floor(f));
  float u = smoothstep(0.0, 1.0, fract(f));
  return mix(c[i], c[(i + 1) % 5], u);
}
float grain(vec2 fc) {
  return (hash12(fc + fract(uTime * 7.13) * 113.0) - 0.5) / 255.0 * 3.0;
}
vec2 centred(vec2 uv) {
  return (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
}
vec2 pointerAt() {
  return uPointer.xy * 0.5 * vec2(uRes.x / uRes.y, 1.0);
}
float rings(vec2 p, float speed, float width) {
  float r = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 t = uRipple[i];
    float age = uTime - t.z;
    if (t.w <= 0.0 || age < 0.0 || age > 4.0) continue;
    vec2 at = centred(t.xy);
    float d = length(p - at) - age * speed;
    r += t.w * exp(-d * d / (width * width)) * exp(-age * 0.9);
  }
  return r;
}
`;

const CAUSTIC_GLSL = /* glsl */ `
float caustic(vec2 p, float time){
  p = mod(p, 6.2831853) - 250.0;
  vec2 i = p; float c = 1.0; float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = (1.7 + time) * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0; c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 3.0);
}
`;

const FRAGMENT = /* glsl */ `
${CAUSTIC_GLSL}
in vec2 vUv;
out vec4 outColor;

void main() {
  vec2 p = centred(vUv);
  vec2 pp = pointerAt();
  float r = rings(p, 0.2, 0.06);
  vec2 q = p * 3.1 + (pp - p) * 0.12 * uPointer.z + vec2(uProgress * 0.6, 0.0);
  q += normalize(p + 1e-4) * r * 0.3;
  q += (vec2(fbm(p * 2.0 + uTime * 0.03), fbm(p * 2.0 - uTime * 0.03 + 4.0)) - 0.5) * 0.35;
  float c = caustic(q * 2.2, uTime * 0.16);
  float c2 = caustic(q * 2.2 + vec2(0.05, 0.02), uTime * 0.16 + 0.4);
  float web = clamp(c * 0.65 + c2 * 0.35, 0.0, 2.0);

  vec2 uv = vUv;
  float quiet = smoothstep(0.85, 0.15, length((uv - vec2(0.12, 0.12)) * vec2(1.25, 1.6)));
  float sun = 0.55 + 0.45 * smoothstep(0.0, 1.1, uv.x * 0.6 + uv.y * 0.7) + 0.5 * exp(-dot(p - pp, p - pp) / 0.08) * uPointer.z;
  float k = web * sun * mix(1.0, 0.28, quiet);

  vec3 base = mix(SHADE, GROUND * 1.06, smoothstep(0.0, 1.0, uv.y));
  base += SLATE * 0.07 * (1.0 - quiet);
  vec3 col = base + mix(SLATE, AQUA, clamp(k, 0.0, 1.0)) * k * 0.42;
  col += film(c * 0.4 + uv.x * 0.5 + uTime * 0.02) * pow(clamp(k - 0.7, 0.0, 1.0), 1.5) * 0.35;
  col = min(col, vec3(0.92));

  float alpha = smoothstep(0.98, 0.7, uv.y);
  col += grain(gl_FragCoord.xy);
  outColor = vec4(col * alpha, alpha);
}`;

const PRELUDE = "#version 300 es\nprecision highp float;\nprecision highp int;\n";
const VERTEX = `
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
/** The site's still moment for its posters (components/graphics/living.ts STILL_T). */
const STILL_T = 6;

function start(canvas: HTMLCanvasElement, still: boolean): (() => void) | null {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) return null;
  const make = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
  };
  const vs = make(gl.VERTEX_SHADER, PRELUDE + COMMON + VERTEX);
  const fs = make(gl.FRAGMENT_SHADER, PRELUDE + COMMON + FRAGMENT);
  if (!vs || !fs) return null;
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  const vao = gl.createVertexArray();
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const loc = { t: u("uTime"), res: u("uRes"), ptr: u("uPointer"), prog: u("uProgress"), rip: u("uRipple"), step: u("uStep") };

  // The pointer: eased toward where it is, and how near it is eases in and out (the site's useLiving does the same).
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, near: 0, tn: 0 };
  const move = (e: PointerEvent) => {
    ptr.tx = (e.clientX / innerWidth) * 2 - 1;
    ptr.ty = -((e.clientY / innerHeight) * 2 - 1);
    ptr.tn = 1;
  };
  const leave = () => (ptr.tn = 0);
  addEventListener("pointermove", move, { passive: true });
  document.addEventListener("pointerleave", leave);

  const draw = (t: number, dt: number) => {
    // The site caps this graphic at 1.2 million pixels and 1× (soft light looks the same drawn smaller).
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const scale = Math.min(1, Math.sqrt(1.2e6 / Math.max(1, w * h)));
    const W = Math.max(1, Math.round(w * scale));
    const H = Math.max(1, Math.round(h * scale));
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const k = 1 - Math.exp(-4 * dt);
    ptr.x += (ptr.tx - ptr.x) * k;
    ptr.y += (ptr.ty - ptr.y) * k;
    ptr.near += (ptr.tn - ptr.near) * (1 - Math.exp(-2 * dt));
    gl.viewport(0, 0, W, H);
    gl.useProgram(prog);
    gl.bindVertexArray(vao);
    gl.uniform1f(loc.t, t);
    gl.uniform2f(loc.res, W, H);
    gl.uniform3f(loc.ptr, ptr.x, ptr.y, still ? 0 : ptr.near);
    gl.uniform1f(loc.prog, 0.5);
    gl.uniform4fv(loc.rip, new Float32Array(16));
    gl.uniform1f(loc.step, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  let raf = 0;
  let last = performance.now();
  let t = STILL_T;
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (document.visibilityState === "visible") {
      t += dt;
      draw(t, dt);
    }
    raf = requestAnimationFrame(loop);
  };
  if (still) {
    draw(STILL_T, 0);
    addEventListener("resize", () => draw(STILL_T, 0));
  } else raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf);
    removeEventListener("pointermove", move);
    document.removeEventListener("pointerleave", leave);
  };
}

export function Caustic() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const c = ref.current;
    if (!c || !("WebGL2RenderingContext" in window)) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stop = start(c, still);
    if (stop) requestAnimationFrame(() => setLive(true));
    return () => stop?.();
  }, []);
  return (
    <div className={s.layer} aria-hidden>
      <img
        className={s.poster}
        src="/graphics/caustic-wide-1600.avif"
        srcSet="/graphics/caustic-wide-960.avif 960w, /graphics/caustic-wide-1600.avif 1600w, /graphics/caustic-wide-2400.avif 2400w"
        sizes="100vw"
        alt=""
        style={{ opacity: live ? 0 : 1 }}
      />
      <canvas ref={ref} className={s.canvas} style={{ opacity: live ? 1 : 0 }} />
    </div>
  );
}
