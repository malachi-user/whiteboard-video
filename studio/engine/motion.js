'use strict';
// ============================================================================
// motion.js · Motion Forge engine · time, easing, keyframes, springs, noise.
// Everything here is a pure function of its inputs. A film is a pure function
// of t, so any frame can be rendered alone and match a sequential render.
// ============================================================================

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const invLerp = (a, b, x) => a === b ? 0 : (x - a) / (b - a);
const map = (x, a, b, c, d, doClamp = true) => { const p = invLerp(a, b, x); return lerp(c, d, doClamp ? clamp(p) : p); };
const fract = x => x - Math.floor(x);
const smoothstep = (a, b, x) => { const p = clamp(invLerp(a, b, x)); return p * p * (3 - 2 * p); };
const deg = d => d * Math.PI / 180;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

// ---- seeded randomness -----------------------------------------------------
// rng(seed) -> () => [0,1). mulberry32. Never use Math.random in a film.
function rng(seed = 1) {
  let a = (seed | 0) ^ 0x9e3779b9;
  return () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// hash(...ints) -> [0,1). Stateless: same inputs, same number.
function hash(...n) {
  let h = 2166136261 >>> 0;
  for (const v of n) { h ^= Math.floor(v * 1000003) | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; }
  return (h >>> 0) / 4294967296;
}
const pick = (arr, r) => arr[Math.floor(r * arr.length) % arr.length];

// ---- noise (value noise with quintic fade, seeded) -------------------------
const _fade = t => t * t * t * (t * (t * 6 - 15) + 10);
function noise1(x, seed = 0) { const i = Math.floor(x), f = x - i; return lerp(hash(i, seed), hash(i + 1, seed), _fade(f)) * 2 - 1; }
function noise2(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = _fade(x - ix), fy = _fade(y - iy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fy) * 2 - 1;
}
function noise3(x, y, z, seed = 0) {
  const iz = Math.floor(z), fz = _fade(z - iz);
  return lerp(noise2(x, y, seed + iz * 131), noise2(x, y, seed + (iz + 1) * 131), fz);
}
// fbm: layered noise, returns about [-1,1]
function fbm(x, y = 0, seed = 0, oct = 4, lac = 2, gain = .5) { let s = 0, a = .5, f = 1, n = 0; for (let o = 0; o < oct; o++) { s += a * noise2(x * f, y * f, seed + o * 17); n += a; a *= gain; f *= lac; } return s / n; }
// wiggle(t, freq, amp, seed, oct): After Effects style smooth random drift
function wiggle(t, freq = 2, amp = 10, seed = 1, oct = 2) { let s = 0, a = 1, f = freq, n = 0; for (let o = 0; o < oct; o++) { s += a * noise1(t * f, seed + o * 57); n += a; a *= .5; f *= 2; } return s / n * amp; }
function wiggle2(t, freq = 2, amp = 10, seed = 1) { return [wiggle(t, freq, amp, seed), wiggle(t, freq, amp, seed + 999)]; }

// ---- easing ------------------------------------------------------------------
// E.name(p) with p in [0,1]. E.bezier(x1,y1,x2,y2) is the After Effects /
// CSS cubic-bezier speed graph. Presets named after how they feel.
function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = t => ((ax * t + bx) * t + cx) * t, sy = t => ((ay * t + by) * t + cy) * t, dx = t => (3 * ax * t + 2 * bx) * t + cx;
  return p => {
    if (p <= 0) return 0; if (p >= 1) return 1;
    let t = p; for (let i = 0; i < 8; i++) { const e = sx(t) - p, d = dx(t); if (Math.abs(e) < 1e-6) break; if (Math.abs(d) < 1e-6) break; t -= e / d; }
    if (t < 0 || t > 1 || Math.abs(sx(t) - p) > 1e-4) { let lo = 0, hi = 1; t = p; for (let i = 0; i < 30; i++) { const x = sx(t); if (Math.abs(x - p) < 1e-6) break; if (x < p) lo = t; else hi = t; t = (lo + hi) / 2; } }
    return sy(t);
  };
}
const E = {
  linear: p => p,
  inSine: p => 1 - Math.cos(p * Math.PI / 2), outSine: p => Math.sin(p * Math.PI / 2), inOutSine: p => -(Math.cos(Math.PI * p) - 1) / 2,
  inQuad: p => p * p, outQuad: p => 1 - (1 - p) * (1 - p), inOutQuad: p => p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2,
  inCubic: p => p * p * p, outCubic: p => 1 - Math.pow(1 - p, 3), inOutCubic: p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2,
  inQuart: p => p ** 4, outQuart: p => 1 - Math.pow(1 - p, 4), inOutQuart: p => p < .5 ? 8 * p ** 4 : 1 - Math.pow(-2 * p + 2, 4) / 2,
  inQuint: p => p ** 5, outQuint: p => 1 - Math.pow(1 - p, 5), inOutQuint: p => p < .5 ? 16 * p ** 5 : 1 - Math.pow(-2 * p + 2, 5) / 2,
  inExpo: p => p === 0 ? 0 : Math.pow(2, 10 * p - 10), outExpo: p => p === 1 ? 1 : 1 - Math.pow(2, -10 * p),
  inOutExpo: p => p === 0 ? 0 : p === 1 ? 1 : p < .5 ? Math.pow(2, 20 * p - 10) / 2 : (2 - Math.pow(2, -20 * p + 10)) / 2,
  inCirc: p => 1 - Math.sqrt(1 - p * p), outCirc: p => Math.sqrt(1 - (p - 1) ** 2), inOutCirc: p => p < .5 ? (1 - Math.sqrt(1 - (2 * p) ** 2)) / 2 : (Math.sqrt(1 - (-2 * p + 2) ** 2) + 1) / 2,
  inBack: (p, s = 1.70158) => (s + 1) * p ** 3 - s * p * p,
  outBack: (p, s = 1.70158) => 1 + (s + 1) * (p - 1) ** 3 + s * (p - 1) ** 2,
  inOutBack: (p, s = 1.70158 * 1.525) => p < .5 ? ((2 * p) ** 2 * ((s + 1) * 2 * p - s)) / 2 : ((2 * p - 2) ** 2 * ((s + 1) * (p * 2 - 2) + s) + 2) / 2,
  outElastic: (p, amp = 1, per = .3) => p === 0 ? 0 : p === 1 ? 1 : amp * Math.pow(2, -10 * p) * Math.sin((p - per / 4) * TAU / per) + 1,
  inElastic: (p, amp = 1, per = .3) => 1 - E.outElastic(1 - p, amp, per),
  outBounce: p => { const n = 7.5625, d = 2.75; if (p < 1 / d) return n * p * p; if (p < 2 / d) return n * (p -= 1.5 / d) * p + .75; if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + .9375; return n * (p -= 2.625 / d) * p + .984375; },
  inBounce: p => 1 - E.outBounce(1 - p),
  bezier: cubicBezier,
  // steps(n): stop-motion quantize inside a move
  steps: n => p => Math.min(1, Math.floor(p * n) / (n - 1 || 1)),
};
// Motion designer presets (speed graphs). "snappy" is the default for UI/mograph.
E.easy = cubicBezier(.33, 0, .67, 1);          // AE "Easy Ease"
E.smooth = cubicBezier(.45, 0, .2, 1);
E.snappy = cubicBezier(.16, 1, .3, 1);         // fast in, long settle (expo-out feel)
E.anticipate = cubicBezier(.6, -.28, .74, .05);
E.overshoot = cubicBezier(.34, 1.56, .64, 1);
E.whip = cubicBezier(.85, 0, .15, 1);          // hard in-out for whip transitions
E.drop = cubicBezier(.55, 0, 1, .45);          // gravity-like accelerate

const _ease = e => typeof e === 'function' ? e : typeof e === 'string' ? (E[e] || E.linear) : Array.isArray(e) ? cubicBezier(...e) : E.linear;

// prog(t, a, b, ease): 0 before a, 1 after b, eased in between.
function prog(t, a, b, ease = E.linear) { return _ease(ease)(clamp(invLerp(a, b, t))); }
// tween(t, a, b, from, to, ease) -> value
function tween(t, a, b, from, to, ease = E.easy) { return mix(from, to, prog(t, a, b, ease)); }

// ---- colour ----------------------------------------------------------------------
function hex2rgb(h) { h = h.replace('#', ''); if (h.length === 3 || h.length === 4) h = [...h].map(x => x + x).join(''); const n = parseInt(h.slice(0, 6), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255, h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1]; }
function rgb2hex(r, g, b) { return '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join(''); }
function rgba(hex, a = 1) { const [r, g, b, a0] = hex2rgb(hex); return `rgba(${r},${g},${b},${a * a0})`; }
function mixColor(a, b, t) { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)); }
function hsl(h, s, l, a = 1) { return `hsla(${h},${s}%,${l}%,${a})`; }
// palette(colors, t): sample a gradient of colours at t in [0,1]
function palette(colors, t) { t = clamp(t); const n = colors.length - 1, i = Math.min(n - 1, Math.floor(t * n)); return mixColor(colors[i], colors[i + 1], t * n - i); }

// mix(a, b, t) works for numbers, arrays of numbers and '#hex' colours
function mix(a, b, t) {
  if (typeof a === 'number') return a + (b - a) * t;
  if (typeof a === 'string') return mixColor(a, b, t);
  if (Array.isArray(a)) return a.map((v, i) => mix(v, b[i], t));
  if (a && typeof a === 'object') { const o = {}; for (const k in a) o[k] = k in b ? mix(a[k], b[k], t) : a[k]; return o; }
  return t < 1 ? a : b;
}

// ---- keyframes -------------------------------------------------------------
// kf(t, keys): keys = [[t0, v0], [t1, v1, ease], [t2, v2, ease, 'hold'] ...]
// The ease on a key shapes the segment ARRIVING at it (like AE's incoming influence,
// simplified). A 4th element 'hold' freezes the previous value until this key.
function kf(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1, e = E.easy, mode] = keys[i];
    if (t < t1) {
      const [t0, v0] = keys[i - 1];
      if (mode === 'hold') return v0;
      return mix(v0, v1, _ease(e)(invLerp(t0, t1, t)));
    }
  }
  return keys[keys.length - 1][1];
}
// kfs(t, {x: keys, y: keys, ...}) -> {x, y, ...}
function kfs(t, tracks) { const o = {}; for (const k in tracks) o[k] = kf(t, tracks[k]); return o; }

// ---- physics -----------------------------------------------------------------
// spring(t, opts): analytic damped spring from `from` to `to`, starting at t=0.
// k = stiffness, c = damping, m = mass, v0 = initial velocity. Returns value.
function spring(t, { from = 0, to = 1, k = 170, c = 26, m = 1, v0 = 0 } = {}) {
  if (t <= 0) return from;
  const w0 = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m)), x0 = from - to;
  let x;
  if (z < 1) { const wd = w0 * Math.sqrt(1 - z * z); x = Math.exp(-z * w0 * t) * (x0 * Math.cos(wd * t) + ((v0 + z * w0 * x0) / wd) * Math.sin(wd * t)); }
  else if (z === 1) x = Math.exp(-w0 * t) * (x0 + (v0 + w0 * x0) * t);
  else { const r1 = -w0 * (z - Math.sqrt(z * z - 1)), r2 = -w0 * (z + Math.sqrt(z * z - 1)), c2 = (v0 - r1 * x0) / (r2 - r1), c1 = x0 - c2; x = c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t); }
  return to + x;
}
// Preset springs (feel names match what designers ask for)
const SPRING = { gentle: { k: 120, c: 14 }, wobbly: { k: 180, c: 12 }, stiff: { k: 260, c: 26 }, snappy: { k: 400, c: 28 }, slow: { k: 60, c: 16 }, pop: { k: 520, c: 18 } };
// springAt(t, start, from, to, preset)
function springAt(t, start, from, to, preset = SPRING.wobbly) { return spring(t - start, { from, to, ...(typeof preset === 'string' ? SPRING[preset] : preset) }); }
// bounceDrop(t, start, h, g, restitution): ball dropped from height h (px), returns y offset (0 = ground)
function bounceDrop(t, start, h = 400, g = 3000, e = .45) {
  let tt = t - start; if (tt <= 0) return -h;
  let v = Math.sqrt(2 * g * h), tf = v / g; // first fall duration
  if (tt < tf) return -h + .5 * g * tt * tt;
  tt -= tf; v *= e;
  for (let b = 0; b < 8 && v > 20; b++) { const air = 2 * v / g; if (tt < air) return -(v * tt - .5 * g * tt * tt); tt -= air; v *= e; }
  return 0;
}

// ---- time tools --------------------------------------------------------------
// step(t, fps): hold drawings on twos/threes (12 or 8 fps) for a hand-made feel
const step = (t, fps = 12) => Math.floor(t * fps + 1e-6) / fps;
// stagger(i, n, each, from): delay for item i of n. from: 'start'|'end'|'center'|'edges'|'random'
function stagger(i, n, each = .05, from = 'start', seed = 7) {
  let k = i;
  if (from === 'end') k = n - 1 - i;
  else if (from === 'center') k = Math.abs(i - (n - 1) / 2);
  else if (from === 'edges') k = (n - 1) / 2 - Math.abs(i - (n - 1) / 2);
  else if (from === 'random') k = hash(i, seed) * (n - 1);
  return k * each;
}
// tempo(bpm, offset): beat grid shared by picture and sound.
//   B.beat(n) -> seconds of beat n · B.bar(n) · B.at(t) -> {beat, phase} · B.pulse(t, w) -> 1 on the beat decaying
function tempo(bpm = 120, offset = 0, beatsPerBar = 4) {
  const spb = 60 / bpm;
  return {
    bpm, spb, offset,
    beat: n => offset + n * spb,
    bar: n => offset + n * spb * beatsPerBar,
    at: t => { const b = (t - offset) / spb; return { beat: Math.floor(b), phase: fract(b) }; },
    pulse: (t, w = .18, every = 1) => { const b = (t - offset) / (spb * every); if (b < 0) return 0; return Math.exp(-fract(b) * spb * every / w * 3); },
    snap: t => offset + Math.round((t - offset) / spb) * spb,
  };
}
// scenes([[name, start, end], ...]) -> S.at(t) = {name, i, t (local), p (0..1), dur} and S.get(name)
function scenes(list) {
  const arr = list.map(([name, a, b], i) => ({ name, a, b, i }));
  return {
    list: arr,
    at(t) { let s = arr[0]; for (const x of arr) if (t >= x.a) s = x; return { name: s.name, i: s.i, t: t - s.a, p: clamp(invLerp(s.a, s.b, t)), dur: s.b - s.a, a: s.a, b: s.b }; },
    get(name) { return arr.find(x => x.name === name); },
    local(t, name) { const s = arr.find(x => x.name === name); return { t: t - s.a, p: clamp(invLerp(s.a, s.b, t)), on: t >= s.a && t < s.b }; },
  };
}
// loop(t, period): repeat a cycle · pingpong(t, period)
const loop = (t, period) => ((t % period) + period) % period;
const pingpong = (t, period) => { const x = loop(t, period * 2); return x < period ? x : period * 2 - x; };

// ---- geometry helpers ------------------------------------------------------------
const polar = (cx, cy, r, a) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
const rot2 = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
// arcPath: position along a quadratic arc from A to B with height h at progress p (jumps, throws)
function arcPath(ax, ay, bx, by, h, p) { return [lerp(ax, bx, p), lerp(ay, by, p) - 4 * h * p * (1 - p)]; }

if (typeof module !== 'undefined') module.exports = { TAU, clamp, lerp, invLerp, map, fract, smoothstep, deg, dist, rng, hash, pick, noise1, noise2, noise3, fbm, wiggle, wiggle2, cubicBezier, E, prog, tween, hex2rgb, rgb2hex, rgba, mixColor, hsl, palette, mix, kf, kfs, spring, SPRING, springAt, bounceDrop, step, stagger, tempo, scenes, loop, pingpong, polar, rot2, arcPath };
