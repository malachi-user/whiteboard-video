'use strict';
// ============================================================================
// audio.js · Motion Forge engine · a complete synth studio in WebAudio.
// No samples, no libraries. Same code runs live (AudioContext) and in the
// render (OfflineAudioContext), so what you preview is what you get.
//
// In a film:   score(A) { A.groove('synthwave', 0, 8, { bpm: 100, chords: 'Am F C G' }); A.impact(4.0); }
// Times are seconds from film start. Notes are MIDI numbers or names ('C4', 'F#3').
//
// Buses: A.music (ducks on impacts) · A.sfx · reverb + tempo delay sends · master comp + soft clip.
// render.mjs normalizes the final mix to -14 LUFS, so balance, don't chase loudness.
// ============================================================================
const _NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function midi(n) { if (typeof n === 'number') return n; const m = /^([A-G])([#b]?)(-?\d)$/.exec(n); if (!m) throw new Error('bad note ' + n); return 12 * (+m[3] + 1) + _NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); }
const mtof = m => 440 * Math.pow(2, (midi(m) - 69) / 12);
// chord('Am7', 4) -> midi notes rooted at octave 4. Qualities: '', m, 7, m7, maj7, sus2, sus4, dim, aug, add9, m9, 9, 6, m6
const _Q = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus2: [0, 2, 7], sus4: [0, 5, 7], dim: [0, 3, 6], aug: [0, 4, 8], add9: [0, 4, 7, 14], m9: [0, 3, 7, 10, 14], 9: [0, 4, 7, 10, 14], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 5: [0, 7] };
function chord(name, oct = 4) {
  const m = /^([A-G])([#b]?)(.*)$/.exec(name.trim()); if (!m) throw new Error('bad chord ' + name);
  const root = 12 * (oct + 1) + _NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return (_Q[m[3]] || _Q['']).map(i => root + i);
}
const chordRoot = (name, oct = 2) => chord(name, oct)[0];
// scale('A', 'minor', 4) -> 7 midi notes. modes: major minor dorian phrygian lydian mixolydian pentatonic minorPent harmonicMinor
const _SC = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10], pentatonic: [0, 2, 4, 7, 9], minorPent: [0, 3, 5, 7, 10], harmonicMinor: [0, 2, 3, 5, 7, 8, 11] };
function scale(root = 'C', mode = 'major', oct = 4) { const r = midi(root + oct); return (_SC[mode] || _SC.major).map(i => r + i); }

function audioKit(ac, t0, dest, o = {}) {
  const { reverb = .22, music = .6, sfx = .85, revSec = 2.4, delay = .0, dur = 60, from = 0, seed = 11, bpm = 120 } = o;
  const SR = ac.sampleRate, R = typeof rng === 'function' ? rng(seed) : Math.random;
  // ---- master chain -------------------------------------------------------------
  const clip = ac.createWaveShaper(); { const n = 2048, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * 1.2) / Math.tanh(1.2); } clip.curve = c; clip.oversample = '2x'; }
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 3; comp.attack.value = .005; comp.release.value = .18;
  const master = ac.createGain(); master.gain.value = .85;
  master.connect(comp); comp.connect(clip); clip.connect(dest);
  // ---- sends ---------------------------------------------------------------------
  const rv = ac.createConvolver(); {
    const len = Math.ceil(SR * revSec), ir = ac.createBuffer(2, len, SR), pre = Math.floor(SR * .018);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch), r = typeof rng === 'function' ? rng(seed * 7 + ch) : Math.random; for (let k = pre; k < len; k++) d[k] = (r() * 2 - 1) * Math.pow(1 - (k - pre) / (len - pre), 2.6) * (k < pre + SR * .03 ? .5 : 1); }
    rv.buffer = ir;
  }
  const rvG = ac.createGain(); rvG.gain.value = 1; rv.connect(rvG); rvG.connect(master);
  const dl = ac.createDelay(2), dlFb = ac.createGain(), dlLp = ac.createBiquadFilter(), dlG = ac.createGain();
  dl.delayTime.value = Math.min(1.99, 60 / bpm * .75); dlFb.gain.value = .38; dlLp.type = 'lowpass'; dlLp.frequency.value = 3200; dlG.gain.value = 1;
  dl.connect(dlLp); dlLp.connect(dlFb); dlFb.connect(dl); dlLp.connect(dlG); dlG.connect(master);
  const bus = (g, rvAmt, dlAmt = 0) => { const b = ac.createGain(); b.gain.value = g; b.connect(master); const s = ac.createGain(); s.gain.value = rvAmt; b.connect(s); s.connect(rv); if (dlAmt) { const d = ac.createGain(); d.gain.value = dlAmt; b.connect(d); d.connect(dl); } return b; };
  const musicB = bus(music, reverb, delay), sfxB = bus(sfx, reverb * .6), dry = bus(1, 0);
  // ---- noise buffers -------------------------------------------------------------
  const mkNoise = (kind) => { const b = ac.createBuffer(1, SR * 2, SR), d = b.getChannelData(0), r = typeof rng === 'function' ? rng(seed + kind.length * 31) : Math.random; let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let k = 0; k < d.length; k++) { const w = r() * 2 - 1; if (kind === 'white') d[k] = w; else if (kind === 'pink') { b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913; d[k] = (b0 + b1 + b2 + w * .1848) * .2; } else { last = (last + .02 * w) / 1.02; d[k] = last * 3.5; } } return b; };
  const NB = { white: mkNoise('white'), pink: mkNoise('pink'), brown: mkNoise('brown') };

  const at = t => t0 + t;
  const skip = t => t < from - .004 || t > dur + 2;
  const A = { ac, t0, at, mtof, midi, chord, scale, music: musicB, sfx: sfxB, dry, master, reverb: rv, delay: dl, SR };

  // ---- core voices ---------------------------------------------------------------
  // env: attack -> peak, hold, exponential release. Works with node.gain.
  const env = (g, t, a, peak, hold, rel) => { const p = g.gain; p.setValueAtTime(0, at(t)); p.linearRampToValueAtTime(peak, at(t + a)); if (hold > 0) p.setValueAtTime(peak, at(t + a + hold)); p.exponentialRampToValueAtTime(.0001, at(t + a + hold + rel)); p.setValueAtTime(0, at(t + a + hold + rel + .01)); };
  const route = (node, out, pan) => { if (pan) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); p.connect(out); } else node.connect(out); };
  // osc(type, freq, t, dur, opts) -> OscillatorNode. opts: out, gain, a, rel, lp, hp, q, detune, pan, to (glide freq), glide, vib, vibRate, wave (PeriodicWave)
  A.osc = (type, f, t, d, op = {}) => {
    if (skip(t)) return null;
    const { out = musicB, gain = .2, a = .005, rel = null, lp = 0, hp = 0, q = .7, detune = 0, pan = 0, to = 0, glide = .08, vib = 0, vibRate = 5.5, wave = null } = op;
    const n = ac.createOscillator(), g = ac.createGain();
    if (wave) n.setPeriodicWave(wave); else n.type = type;
    n.frequency.setValueAtTime(f, at(t)); n.detune.value = detune;
    if (to) n.frequency.exponentialRampToValueAtTime(Math.max(1, to), at(t + glide));
    if (vib) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = vibRate; lg.gain.value = f * vib; l.connect(lg); lg.connect(n.frequency); l.start(at(t)); l.stop(at(t + d + (rel ?? .1) + .2)); }
    let src = n;
    if (lp) { const b = ac.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = lp; b.Q.value = q; src.connect(b); src = b; }
    if (hp) { const b = ac.createBiquadFilter(); b.type = 'highpass'; b.frequency.value = hp; src.connect(b); src = b; }
    src.connect(g); route(g, out, pan);
    const r = rel ?? Math.max(.02, d * .35); env(g, t, a, gain, Math.max(0, d - a - r * .3), r);
    n.start(at(t)); n.stop(at(t + d + r + .1)); return n;
  };
  // noise(t, dur, opts) -> BiquadFilterNode (ramp its .frequency). opts: out, gain, color, type, f, q, a, rel, to, pan
  A.noise = (t, d, op = {}) => {
    if (skip(t)) return null;
    const { out = sfxB, gain = .1, color = 'white', type = 'lowpass', f = 2000, q = .8, a = .004, rel = null, to = 0, pan = 0 } = op;
    const s = ac.createBufferSource(); s.buffer = NB[color] || NB.white; s.loop = true; s.loopStart = (R() * 1.5); s.loopEnd = 2;
    const b = ac.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, at(t)); b.Q.value = q; if (to) b.frequency.exponentialRampToValueAtTime(Math.max(20, to), at(t + d));
    const g = ac.createGain(); s.connect(b); b.connect(g); route(g, out, pan);
    const r = rel ?? Math.max(.02, d * .5); env(g, t, a, gain, Math.max(0, d - a - r * .5), r);
    s.start(at(t), s.loopStart); s.stop(at(t + d + r + .1)); return b;
  };
  // pulse wave with duty cycle (chiptune)
  const _pw = {}; const pulseWave = duty => { const k = duty.toFixed(3); if (_pw[k]) return _pw[k]; const n = 64, re = new Float32Array(n), im = new Float32Array(n); for (let i = 1; i < n; i++) im[i] = 2 / (i * Math.PI) * Math.sin(i * Math.PI * duty) * 2; return (_pw[k] = ac.createPeriodicWave(re, im)); };

  // ---- drums -------------------------------------------------------------------
  A.kick = (t, v = .9, { tone = 52, punch = 150, decay = .32, click = .25, out = musicB } = {}) => { if (skip(t)) return; A.osc('sine', punch, t, decay, { out, gain: v * .9, a: .002, rel: decay, to: tone, glide: .07 }); A.noise(t, .012, { out, gain: v * click * .3, type: 'highpass', f: 3000 }); if (A._pump) A.duck(t, A._pump, .02, 60 / A._bpm * .7); };
  A.snare = (t, v = .6, { tone = 190, snap = 1, out = musicB, tail = .18 } = {}) => { if (skip(t)) return; A.osc('triangle', tone, t, .1, { out, gain: v * .35, a: .001, rel: .1, to: tone * .6 }); A.noise(t, tail, { out, gain: v * .4 * snap, type: 'bandpass', f: 3400, q: .6, rel: tail }); A.noise(t, .05, { out, gain: v * .2, type: 'highpass', f: 6000 }); };
  A.clap = (t, v = .5, { out = musicB } = {}) => { if (skip(t)) return; for (let k = 0; k < 3; k++) A.noise(t + k * .011, .02, { out, gain: v * .35, type: 'bandpass', f: 1300, q: 1.1 }); A.noise(t + .033, .16, { out, gain: v * .3, type: 'bandpass', f: 1500, q: .9, rel: .16 }); };
  A.hat = (t, v = .18, open = false, { out = musicB, pan = .15 } = {}) => A.noise(t, open ? .22 : .035, { out, gain: v * .5, type: 'highpass', f: open ? 7000 : 8500, rel: open ? .22 : .03, pan });
  A.rim = (t, v = .3) => { A.osc('square', 1700, t, .02, { gain: v * .15, a: .001, rel: .03, lp: 3500 }); A.noise(t, .02, { out: musicB, gain: v * .1, type: 'bandpass', f: 2500, q: 3 }); };
  A.tom = (t, note = 'A2', v = .6) => A.osc('sine', mtof(note) * 1.4, t, .35, { gain: v * .6, a: .002, rel: .35, to: mtof(note), glide: .12 });
  A.shaker = (t, v = .1) => A.noise(t, .06, { out: musicB, gain: v, type: 'bandpass', f: 7500, q: 1.5, a: .02, rel: .04, pan: -.2 });
  A.taiko = (t, v = 1) => { A.osc('sine', 120, t, .7, { gain: v * .9, a: .003, rel: .7, to: 48, glide: .2, out: musicB }); A.noise(t, .25, { out: musicB, gain: v * .25, type: 'lowpass', f: 600, rel: .25 }); A.noise(t, .03, { out: musicB, gain: v * .2, type: 'bandpass', f: 1800 }); };
  A.crash = (t, v = .3) => A.noise(t, 1.8, { out: musicB, gain: v * .35, type: 'highpass', f: 5000, rel: 1.8, pan: .1 });

  // ---- tonal instruments -------------------------------------------------------
  A.bass = (t, n, d = .4, v = .5, { type = 'sine', lp = 900, out = musicB, glideFrom = 0 } = {}) => { if (skip(t)) return; const f = mtof(n); A.osc(type, glideFrom ? mtof(glideFrom) : f, t, d, { out, gain: v * .55, a: .004, rel: .08, lp, to: glideFrom ? f : 0, glide: .06 }); if (type !== 'sine') A.osc('sine', f / 2 > 30 ? f : f, t, d, { out, gain: v * .35, a: .004, rel: .08 }); };
  A.sub = (t, n, d = .8, v = .6) => A.osc('sine', mtof(n), t, d, { gain: v * .6, a: .01, rel: .15 });
  A.saw = (t, n, d, v = .2, { lp = 2400, detune = 12, out = musicB, pan = 0, a = .01, rel = .15 } = {}) => { const f = mtof(n); A.osc('sawtooth', f, t, d, { out, gain: v * .5, a, rel, lp, detune: -detune, pan: pan - .2 }); A.osc('sawtooth', f, t, d, { out, gain: v * .5, a, rel, lp, detune, pan: pan + .2 }); };
  A.pluck = (t, n, v = .3, { bright = 3200, out = musicB, pan = 0, d = .5 } = {}) => { const f = mtof(n); A.osc('triangle', f, t, d, { out, gain: v * .5, a: .002, rel: d, lp: bright, pan }); A.osc('sawtooth', f, t, d * .4, { out, gain: v * .18, a: .002, rel: d * .4, lp: bright * .7, pan }); };
  A.keys = (t, notes, d = .8, v = .25, { lp = 2600, out = musicB } = {}) => [].concat(notes).forEach((n, j) => { const f = mtof(n); A.osc('sine', f, t + j * .004, d, { out, gain: v * .4, a: .004, rel: d * .8, lp }); A.osc('sine', f * 4, t, d * .25, { out, gain: v * .07, a: .002, rel: .2 }); A.osc('triangle', f * 2, t, d * .5, { out, gain: v * .08, a: .003, rel: d * .4, lp }); });
  A.piano = (t, n, d = 1.4, v = .3, { out = musicB, pan = 0 } = {}) => { if (skip(t)) return; const f = mtof(n); [[1, 1], [2, .45], [3, .22], [4, .12], [5, .06]].forEach(([h, a]) => A.osc('sine', f * h * (1 + .0006 * h * h), t, d / h ** .3, { out, gain: v * a * .45, a: .002, rel: d / h ** .4, pan })); A.noise(t, .02, { out, gain: v * .05, type: 'bandpass', f: f * 6, q: 2 }); };
  A.pad = (t, d, notes, v = .12, { type = 'sawtooth', lp = 1800, a = .6, rel = .8, out = musicB, detune = 9 } = {}) => [].concat(notes).forEach((n, j) => { const f = mtof(n); [-detune, 0, detune].forEach((dt, k) => A.osc(type, f, t, d, { out, gain: v * .22, a, rel, lp, detune: dt, pan: (k - 1) * .5 })); });
  A.strings = (t, d, notes, v = .14, { lp = 2200, out = musicB } = {}) => [].concat(notes).forEach(n => { const f = mtof(n); [-7, 5].forEach((dt, k) => A.osc('sawtooth', f, t, d, { out, gain: v * .22, a: Math.min(.5, d * .3), rel: .5, lp, detune: dt, vib: .004, vibRate: 5 + k, pan: k ? .35 : -.35 })); });
  A.lead = (t, n, d = .3, v = .22, { type = 'sawtooth', lp = 3200, glideFrom = 0, vib = .005, out = musicB, pan = 0 } = {}) => A.osc(type, glideFrom ? mtof(glideFrom) : mtof(n), t, d, { out, gain: v * .45, a: .01, rel: .12, lp, to: glideFrom ? mtof(n) : 0, glide: .05, vib, pan });
  A.bell = (t, n, v = .2, d = 1.8, { out = musicB, pan = 0 } = {}) => { const f = mtof(n); A.osc('sine', f, t, d, { out, gain: v * .45, a: .002, rel: d, pan }); A.osc('sine', f * 2.76, t, d * .35, { out, gain: v * .15, a: .002, rel: d * .35, pan }); A.osc('sine', f * 5.4, t, d * .15, { out, gain: v * .06, a: .001, rel: d * .15, pan }); };
  A.glock = (t, n, v = .2) => A.bell(mtof ? t : t, typeof n === 'number' ? n + 12 : n, v, 1.1);
  A.marimba = (t, n, v = .3) => { const f = mtof(n); A.osc('sine', f, t, .45, { gain: v * .5, a: .002, rel: .45 }); A.osc('sine', f * 3.9, t, .08, { gain: v * .15, a: .001, rel: .08 }); };
  A.pulse = (t, n, d = .15, v = .2, duty = .25, { out = musicB, to = 0 } = {}) => A.osc('square', mtof(n), t, d, { out, gain: v * .35, a: .002, rel: .03, wave: pulseWave(duty), to: to ? mtof(to) : 0, glide: d });
  A.tri = (t, n, d = .2, v = .3) => A.osc('triangle', mtof(n), t, d, { gain: v * .5, a: .002, rel: .03 });
  A.arp = (ta, tb, notes, stepSec = .125, inst = (t, n) => A.pluck(t, n, .22), pattern = 'up') => { const ns = [].concat(notes); const seq = pattern === 'down' ? [...ns].reverse() : pattern === 'updown' ? [...ns, ...ns.slice(1, -1).reverse()] : ns; let k = 0; for (let t = ta; t < tb - .001; t += stepSec, k++) inst(t, seq[k % seq.length], k); };

  // ---- sound design / sfx ------------------------------------------------------------
  A.whoosh = (t, d = .5, v = .35, { dir = 'up', pan = true } = {}) => { const f = A.noise(t, d, { gain: v * .5, color: 'pink', type: 'bandpass', f: dir === 'up' ? 300 : 3500, to: dir === 'up' ? 4500 : 250, q: 1.2, a: d * .55, rel: d * .45 }); if (pan && f) { /* stereo movement via second layer */ A.noise(t + .02, d, { gain: v * .25, color: 'white', type: 'bandpass', f: dir === 'up' ? 800 : 6000, to: dir === 'up' ? 9000 : 600, q: 2, a: d * .6, rel: d * .4, pan: dir === 'up' ? .6 : -.6 }); } };
  A.swish = (t, v = .3) => A.whoosh(t, .22, v, { dir: 'up' });
  A.riser = (t, d = 2, v = .35) => { A.noise(t, d, { gain: v * .4, color: 'white', type: 'bandpass', f: 400, to: 9000, q: 1.5, a: d * .95, rel: .05 }); A.osc('sawtooth', 110, t, d, { out: sfxB, gain: v * .12, a: d * .9, rel: .05, to: 880, glide: d, lp: 5000 }); A.osc('sine', 220, t, d, { out: sfxB, gain: v * .1, a: d * .9, rel: .05, to: 1760, glide: d }); };
  A.downer = (t, d = 1.2, v = .35) => { A.noise(t, d, { gain: v * .35, color: 'pink', type: 'bandpass', f: 6000, to: 200, q: 1.2, a: .01, rel: d }); A.osc('sine', 400, t, d, { out: sfxB, gain: v * .25, a: .01, rel: d, to: 40, glide: d }); };
  A.impact = (t, v = .9, { duck = true } = {}) => { if (skip(t)) return; A.osc('sine', 90, t, 1.2, { out: sfxB, gain: v * .8, a: .002, rel: 1.2, to: 32, glide: .5 }); A.noise(t, .5, { gain: v * .45, color: 'brown', type: 'lowpass', f: 900, rel: .5 }); A.noise(t, .08, { gain: v * .3, type: 'highpass', f: 2500 }); A.noise(t, 1.6, { gain: v * .12, color: 'pink', type: 'lowpass', f: 3000, to: 200, rel: 1.6 }); if (duck) A.duck(t, .15, .01, .9); };
  A.boom = (t, v = .8) => A.osc('sine', 70, t, 1.6, { out: sfxB, gain: v * .8, a: .004, rel: 1.6, to: 28, glide: 1 });
  A.braam = (t, d = 2.2, v = .6, n = 'A1') => { const f = mtof(n); [-14, -5, 0, 7, 12].forEach((dt, k) => A.osc('sawtooth', f * (k === 4 ? 2 : 1), t, d, { out: sfxB, gain: v * .16, a: .03, rel: d * .6, lp: 900, detune: dt, pan: (k - 2) * .25 })); A.osc('sine', f / 2, t, d, { out: sfxB, gain: v * .5, a: .02, rel: d * .6 }); A.duck(t, .2, .02, d * .8); };
  A.hit = (t, v = .6) => { A.osc('sine', 180, t, .25, { out: sfxB, gain: v * .6, a: .001, rel: .25, to: 60, glide: .1 }); A.noise(t, .12, { gain: v * .35, type: 'bandpass', f: 2200, q: .7, rel: .12 }); };
  A.click = (t, v = .3, f = 2400) => A.osc('square', f, t, .012, { out: sfxB, gain: v * .25, a: .0005, rel: .012, lp: 6000 });
  A.tick = (t, v = .2) => { A.osc('sine', 3200, t, .015, { out: sfxB, gain: v * .35, a: .0005, rel: .015 }); };
  A.pop = (t, v = .3, f = 520) => A.osc('sine', f, t, .07, { out: sfxB, gain: v * .5, a: .002, rel: .07, to: f * 2.2, glide: .05 });
  A.blip = (t, n = 'C6', v = .25) => A.osc('square', mtof(n), t, .06, { out: sfxB, gain: v * .2, a: .001, rel: .05, lp: 4000 });
  A.ui = (t, kind = 'confirm', v = .3) => { const s = { confirm: ['E6', 'B6'], notify: ['G5', 'D6', 'G6'], error: ['E4', 'C4'], toggle: ['A5'], send: ['C6', 'G6'], like: ['C6', 'E6', 'G6', 'C7'] }[kind] || ['C6']; s.forEach((n, k) => A.bell(t + k * .07, n, v * .6, .5, { out: sfxB })); };
  A.typewriter = (t, count = 10, rate = .07, v = .25, seedT = 3) => { const r = typeof rng === 'function' ? rng(seedT) : Math.random; for (let k = 0; k < count; k++) { const tt = t + k * rate * (.8 + r() * .4); A.noise(tt, .018, { gain: v * .5, type: 'bandpass', f: 2600 + r() * 1400, q: 2.5 }); A.osc('square', 180 + r() * 60, tt, .01, { out: sfxB, gain: v * .1, a: .0005, rel: .01, lp: 1200 }); } };
  A.keyboard = (t, count = 8, rate = .09, v = .2) => A.typewriter(t, count, rate, v * .7, 9);
  A.glitch = (t, d = .3, v = .3, sd = 5) => { const r = typeof rng === 'function' ? rng(sd) : Math.random; for (let tt = 0; tt < d; tt += .025 + r() * .03) { const f = 80 + r() * 1800; A.osc(r() > .5 ? 'square' : 'sawtooth', f, t + tt, .02 + r() * .03, { out: sfxB, gain: v * .22, a: .0005, rel: .01, lp: 5000 }); if (r() > .6) A.noise(t + tt, .02, { gain: v * .2, type: 'highpass', f: 4000 }); } };
  A.sparkle = (t, v = .25, n = 7, base = 84, stepSec = .045) => { for (let k = 0; k < n; k++) A.bell(t + k * stepSec, base + [0, 4, 7, 12, 16, 19, 24, 28][k % 8], v * .5, 1, { out: sfxB, pan: (k % 2 ? .4 : -.4) }); };
  A.chime = (t, v = .3, n = 'E6') => { A.bell(t, n, v, 2.2, { out: sfxB }); A.bell(t + .09, midi(n) + 7, v * .6, 2, { out: sfxB }); };
  A.shimmer = (t, d = 1.5, v = .15) => { for (let k = 0; k < 10; k++) A.bell(t + k * d / 10, 96 + (k * 5) % 12, v * .3, .8, { out: sfxB, pan: Math.sin(k) * .6 }); };
  A.boing = (t, f0 = 200, f1 = 700, d = .35, v = .3) => A.osc('sine', f0, t, d, { out: sfxB, gain: v * .5, a: .004, rel: d, to: f1, glide: d * .7, vib: .05, vibRate: 22 });
  A.slide = (t, f0, f1, d = .3, v = .2, type = 'sine') => A.osc(type, f0, t, d, { out: sfxB, gain: v * .45, a: .02, rel: d * .5, to: f1, glide: d });
  A.splat = (t, v = .5) => { A.noise(t, .28, { gain: v * .5, type: 'lowpass', f: 900, q: .8, rel: .28 }); A.osc('sine', 160, t, .2, { out: sfxB, gain: v * .5, a: .002, rel: .2, to: 50, glide: .18 }); };
  A.thud = (t, v = .6) => { A.osc('sine', 110, t, .45, { out: sfxB, gain: v * .7, a: .002, rel: .45, to: 34, glide: .4 }); A.noise(t, .3, { gain: v * .4, type: 'lowpass', f: 420, rel: .3 }); };
  A.tapeStop = (t, d = .6, v = .4) => A.osc('sawtooth', 220, t, d, { out: sfxB, gain: v * .3, a: .005, rel: d, to: 30, glide: d, lp: 1500 });
  A.heartbeat = (t, v = .6) => { A.osc('sine', 60, t, .12, { out: sfxB, gain: v * .7, a: .005, rel: .12, to: 40 }); A.osc('sine', 55, t + .22, .14, { out: sfxB, gain: v * .5, a: .005, rel: .14, to: 38 }); };
  A.shutter = (t, v = .4) => { A.noise(t, .02, { gain: v * .5, type: 'highpass', f: 3000 }); A.noise(t + .07, .03, { gain: v * .4, type: 'highpass', f: 2500 }); };
  A.count = (t0c, t1c, v = .15, rate = .05) => { for (let t = t0c; t < t1c; t += rate) A.tick(t, v); };
  A.scratch = (t, v = .4) => { A.noise(t, .12, { gain: v * .4, type: 'bandpass', f: 800, to: 2400, q: 3 }); A.noise(t + .12, .1, { gain: v * .35, type: 'bandpass', f: 2400, to: 600, q: 3 }); };
  // beds: continuous texture across [ta, tb]
  A.vinyl = (ta, tb, v = .06) => { A.noise(ta, tb - ta, { out: musicB, gain: v * .5, color: 'brown', type: 'lowpass', f: 1200, a: .3, rel: .3 }); const r = typeof rng === 'function' ? rng(77) : Math.random; for (let t = ta; t < tb; t += .03 + r() * .25) A.noise(t, .004, { out: musicB, gain: v * (.6 + r()), type: 'highpass', f: 2000 }); };
  A.room = (ta, tb, v = .03) => A.noise(ta, tb - ta, { out: sfxB, gain: v, color: 'brown', type: 'lowpass', f: 500, a: .5, rel: .5 });
  A.wind = (ta, tb, v = .08) => { const f = A.noise(ta, tb - ta, { out: sfxB, gain: v, color: 'pink', type: 'bandpass', f: 500, q: .6, a: 1, rel: 1 }); if (f) for (let t = ta; t < tb; t += 1) f.frequency.linearRampToValueAtTime(350 + 500 * Math.abs(Math.sin(t * 1.3)), at(t)); };
  A.drone = (ta, tb, n = 'A1', v = .12) => A.pad(ta, tb - ta, [n, midi(n) + 7, midi(n) + 12], v, { lp: 700, a: 1.2, rel: 1.5 });

  // ---- mix tools -----------------------------------------------------------------
  // duck(t, depth, attack, release): dip the music bus (sidechain feel)
  A.duck = (t, depth = .3, a = .01, rel = .4) => { if (skip(t)) return; const p = musicB.gain; p.setValueAtTime(music, at(Math.max(0, t - .005))); p.linearRampToValueAtTime(music * depth, at(t + a)); p.linearRampToValueAtTime(music, at(t + a + rel)); };
  // pump(depth): every kick ducks pads/bass (EDM pump). Call before groove().
  A.pump = (depth = .45) => { A._pump = depth; };
  // silence(ta, tb): drop the music for a dramatic gap (the hit before a title)
  A.silence = (ta, tb, fade = .05) => { const p = musicB.gain; p.setValueAtTime(music, at(Math.max(0, ta - fade))); p.linearRampToValueAtTime(.0001, at(ta)); p.setValueAtTime(.0001, at(tb - fade)); p.linearRampToValueAtTime(music, at(tb)); };
  A.fadeOut = (ta, tb) => { const p = master.gain; p.setValueAtTime(.85, at(ta)); p.linearRampToValueAtTime(.0001, at(tb)); };
  A.finish = () => { const p = master.gain; if (dur > .4) { p.setValueAtTime(p.value, at(Math.max(0, dur - .25))); p.linearRampToValueAtTime(0, at(dur)); } };

  // ---- grooves: full arrangements on a beat grid ------------------------------------------
  // groove(style, ta, tb, { bpm, chords: 'Am F C G' | ['Am','F'], barsPerChord: 1, energy: 0..1, key })
  // Styles: uplift lofi synthwave trailer chiptune minimal house playful ambient cinematic hiphop
  A.groove = (style, ta, tb, g = {}) => {
    const bpmG = g.bpm || bpm, spb = 60 / bpmG, bar = spb * 4, E_ = g.energy ?? .8, bpc = g.barsPerChord || 1;
    A._bpm = bpmG; dl.delayTime.setValueAtTime(Math.min(1.99, spb * .75), at(0));
    const ch = typeof g.chords === 'string' ? g.chords.trim().split(/\s+/) : (g.chords || ['Am', 'F', 'C', 'G']);
    const chordAt = t => ch[Math.floor((t - ta) / (bar * bpc) + 1e-6) % ch.length];
    const beats = []; for (let t = ta, b = 0; t < tb - 1e-4; t += spb / 2, b++) beats.push([t, b]); // eighth notes
    const swing = style === 'lofi' || style === 'hiphop' ? spb * .08 : 0;
    const newChord = t => Math.abs(((t - ta) / (bar * bpc)) - Math.round((t - ta) / (bar * bpc))) < 1e-3;
    for (const [t, b] of beats) {
      const beat = b / 2, onBeat = b % 2 === 0, inBar = Math.round(beat) % 4, c = chordAt(t), root = chordRoot(c, 2), tri = chord(c, 4), ts = t + (onBeat ? 0 : swing);
      const chordStart = newChord(t);
      switch (style) {
        case 'uplift':
          if (onBeat) { A.kick(t, .75 * E_); A.bass(t, root + 12, spb * .45, .45); } else { A.hat(ts, .16); A.bass(ts, root + 12, spb * .3, .3); }
          if (onBeat && (inBar === 1 || inBar === 3)) A.clap(t, .45 * E_);
          if (onBeat) A.pluck(t, tri[inBar % tri.length] + 12, .18); else A.pluck(ts, tri[(inBar + 2) % tri.length] + 12, .12);
          if (chordStart) A.pad(t, bar * bpc, tri, .07, { lp: 2200 });
          break;
        case 'lofi':
          if (onBeat && (inBar === 0 || (inBar === 2 && b % 8 === 4))) A.kick(t, .6, { decay: .25, click: .05 }); if (!onBeat && inBar === 2) A.kick(ts, .45, { decay: .2, click: .05 });
          if (onBeat && (inBar === 1 || inBar === 3)) A.snare(t, .35, { snap: .6, tail: .12 });
          A.hat(ts, onBeat ? .12 : .07);
          if (chordStart) { A.keys(t, chord(c + (c.includes('7') ? '' : ''), 4), bar * bpc * .95, .18, { lp: 1400 }); A.bass(t, root, bar * .45, .4, { lp: 500 }); }
          if (!onBeat && inBar === 2) A.bass(ts, root + 7, spb * .8, .3, { lp: 500 });
          break;
        case 'synthwave':
          if (onBeat) A.kick(t, .8 * E_); if (onBeat && (inBar === 1 || inBar === 3)) { A.snare(t, .55, { tail: .3 }); A.clap(t, .2); }
          A.bass(ts, root + (b % 2 ? 12 : 0), spb * .45, .45, { type: 'sawtooth', lp: 700 });
          A.hat(ts, onBeat ? .05 : .12, false);
          if (chordStart) A.pad(t, bar * bpc, tri, .09, { lp: 2400 });
          if (E_ > .5) A.pluck(t, tri[b % tri.length] + 12, .12, { bright: 4200, pan: b % 2 ? .3 : -.3 });
          break;
        case 'trailer':
          for (let s = 0; s < 2; s++) A.saw(t + s * spb / 4, root + 12 + (s % 2 ? 0 : 0), spb / 4 * .8, .12 * E_, { lp: 900 + 1400 * E_, detune: 8 });
          if (onBeat && inBar === 0) { A.taiko(t, .9 * E_); A.sub(t, root, bar * .6, .5); }
          if (onBeat && inBar === 2 && E_ > .6) A.taiko(t, .6 * E_);
          if (chordStart) A.strings(t, bar * bpc, chord(c, 3), .1 + .1 * E_, { lp: 1600 + 2000 * E_ });
          break;
        case 'chiptune':
          if (onBeat && (inBar === 0 || inBar === 2)) A.noise(t, .05, { out: musicB, gain: .25, type: 'lowpass', f: 1200 });
          if (onBeat && (inBar === 1 || inBar === 3)) A.noise(t, .08, { out: musicB, gain: .22, type: 'highpass', f: 2500 });
          A.tri(ts, root + 12 + (b % 4 === 3 ? 7 : 0), spb * .4, .5);
          A.pulse(t, tri[b % tri.length] + 12, spb * .4, .18, .125); A.pulse(t + spb / 4, tri[(b + 1) % tri.length] + 12, spb * .2, .12, .25);
          break;
        case 'minimal':
          if (onBeat && inBar === 0) A.kick(t, .5, { decay: .4, click: .05 });
          if (!onBeat) A.tick(ts, .12); if (onBeat && inBar === 2) A.rim(t, .25);
          if (b % 3 === 0) A.pluck(t, tri[(b / 3 | 0) % tri.length] + 12, .16, { bright: 2400, pan: (b % 2) - .5 });
          if (chordStart) { A.pad(t, bar * bpc, tri, .05, { type: 'triangle', lp: 1600 }); A.sub(t, root, bar * bpc * .9, .35); }
          break;
        case 'house':
          if (onBeat) A.kick(t, .85 * E_); else A.hat(ts, .22, true);
          if (onBeat && (inBar === 1 || inBar === 3)) A.clap(t, .45);
          if (!onBeat) A.bass(ts, root + 12, spb * .35, .45, { type: 'square', lp: 800 });
          if ((b % 8) === 3 || (b % 8) === 6) A.keys(ts, tri, spb * .4, .22, { lp: 3000 });
          break;
        case 'playful':
          if (onBeat && inBar % 2 === 0) { A.bass(t, root + 12, spb * .5, .45); A.kick(t, .35, { click: .05 }); } else if (onBeat) { A.bass(t, root + 19, spb * .4, .3); }
          if (!onBeat) { tri.forEach((n, j) => A.pluck(ts + j * .012, n + 12, .1, { bright: 2800 })); A.hat(ts, .08); }
          if (chordStart) A.bell(t, tri[2] + 12, .12);
          break;
        case 'ambient':
          if (chordStart) { A.pad(t, bar * bpc + .8, tri, .08, { lp: 1200, a: 1.2, rel: 1.5 }); A.sub(t, root, bar * bpc, .25); }
          if (b % 6 === 0) A.bell(t, tri[(b / 6 | 0) % tri.length] + 12, .12, 2.5);
          break;
        case 'cinematic':
          if (chordStart) { A.strings(t, bar * bpc, chord(c, 3), .12 * (.6 + E_ * .6), { lp: 1800 }); A.sub(t, root, bar * bpc * .9, .3); }
          if (b % 2 === 0) A.piano(t, tri[(b / 2) % tri.length] + 12, spb * 2, .22);
          if (onBeat && inBar === 0 && E_ > .5) A.taiko(t, .5 * E_);
          break;
        case 'hiphop':
          if (onBeat && inBar === 0) A.kick(t, .8); if (!onBeat && inBar === 1) A.kick(ts, .6);
          if (onBeat && (inBar === 1 || inBar === 3)) A.snare(t, .5); A.hat(ts, onBeat ? .14 : .09);
          if (chordStart) { A.keys(t, tri, bar * bpc * .9, .16, { lp: 1800 }); A.bass(t, root, bar * .5, .5, { lp: 400 }); }
          break;
        default: throw new Error('unknown groove ' + style);
      }
    }
  };
  A.bpm = bpm; A.tempo = b => (typeof tempo === 'function' ? tempo(b) : null);
  return A;
}
