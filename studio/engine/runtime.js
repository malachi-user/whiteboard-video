'use strict';
// ============================================================================
// runtime.js · Motion Forge engine · canvas, fonts, live player, render hooks.
//
// A film is one HTML file that loads the engine scripts and calls:
//
//   film({
//     title: 'My film', size: [1920, 1080], fps: 30, dur: 8,
//     bg: '#0b0b10',              // null = transparent (for overlays, --alpha)
//     fonts: ['Heebo', 'Anton'],  // embedded families to load ('all' = every one)
//     async setup() {},           // build static layers, geometry, caches
//     draw(c, t, f) {},           // c = 2D context in world units, t = seconds, f = frame
//     score(A) {},                // A = audio kit (audio.js): schedule music + sfx
//     audio: { reverb: .25, music: .6, sfx: .85 },
//     holds: [[7.2, 8]],          // spans where a still frame is intended (QA ignores them)
//   });
//
// Globals after film(): W, H, FPS, DUR, N, S (world->pixel scale), cv, ctx,
// mkCanvas(w,h), layer(drawFn, w, h). Math.random is re-seeded per frame, so a
// careless call stays deterministic, but films should use rng(seed) / hash().
// ============================================================================
const _qs = new URLSearchParams(location.search);
// Engine state lives in MF (films may declare their own const W/H without clashing).
// Convenience copies are published on window (W, H, FPS, DUR, N, S, OUT_W, OUT_H, cv, ctx).
const MF = { W: 1920, H: 1080, FPS: 30, DUR: 5, N: 150, S: 1, OUT_W: 1920, OUT_H: 1080, cv: null, ctx: null, film: null };

function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
// layer(draw, w, h): offscreen canvas at output resolution, drawn in world units.
function layer(draw, w = MF.W, h = MF.H) { const S = MF.S, c = mkCanvas(w * S, h * S), g = c.getContext('2d'); g.setTransform(S, 0, 0, S, 0, 0); draw(g, c); return c; }
// drawLayer(c, L, x, y, w, h): paint a layer() result back in world units
function drawLayer(c, L, x = 0, y = 0, w = L.width / MF.S, h = L.height / MF.S) { c.drawImage(L, x, y, w, h); }

async function _loadFonts(want) {
  if (typeof MF_FONTS === 'undefined') return;
  const list = want === 'all' ? MF_FONTS : MF_FONTS.filter(f => (want || []).includes(f.family));
  await Promise.all(list.map(async f => {
    const opts = {}; if (f.weight) opts.weight = f.weight; if (f.style) opts.style = f.style; if (f.unicodeRange) opts.unicodeRange = f.unicodeRange;
    const ff = new FontFace(f.family, `url(${f.url})`, opts); await ff.load(); document.fonts.add(ff);
  }));
  // warm up: force every family/weight used to rasterize once
  const g = mkCanvas(8, 8).getContext('2d');
  for (const f of list) { g.font = `400 20px "${f.family}"`; g.fillText('אaA1', 0, 10); }
}

function film(cfg) {
  const [W, H] = cfg.size || [1920, 1080];
  const FPS = cfg.fps || 30, DUR = cfg.dur || 5, N = Math.round(DUR * FPS);
  const OUT_W = +_qs.get('w') || W, S = OUT_W / W, OUT_H = Math.round(H * S);
  const cv = mkCanvas(OUT_W, OUT_H); cv.id = 'mf';
  const ctx = cv.getContext('2d', { alpha: true });
  Object.assign(MF, { W, H, FPS, DUR, N, S, OUT_W, OUT_H, cv, ctx, film: cfg });
  for (const k of ['W', 'H', 'FPS', 'DUR', 'N', 'S', 'OUT_W', 'OUT_H', 'cv', 'ctx']) { try { window[k] = MF[k]; } catch (e) { /* film declared its own */ } }

  const bare = _qs.has('bare');
  document.head.insertAdjacentHTML('beforeend', `<style>
    html,body{margin:0;background:#0d0d12;color:#cfd0d8;font:13px/1.4 ui-monospace,Menlo,monospace}
    body{display:flex;flex-direction:column;align-items:center;gap:10px;padding:14px;min-height:100vh;box-sizing:border-box}
    #mfwrap{position:relative;line-height:0}
    canvas#mf{max-width:min(92vw,${W >= H ? 1100 : 460}px);max-height:78vh;width:auto;height:auto;background:repeating-conic-gradient(#1c1c24 0% 25%,#15151b 0% 50%) 50%/24px 24px;border-radius:6px;box-shadow:0 0 0 1px #2a2a33}
    #safe{position:absolute;inset:0;pointer-events:none;display:none}
    .mfbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center}
    .mfbar button{background:#1d1d25;color:#e8e8ee;border:1px solid #34343f;padding:6px 12px;cursor:pointer;font:inherit;border-radius:5px}
    .mfbar button:hover{background:#262631} .mfbar input[type=range]{width:min(60vw,520px)}
    .mfhint{opacity:.55;font-size:11px}
    body.bare{padding:0;background:transparent} body.bare .mfbar,body.bare .mfhint,body.bare h1{display:none}
    body.bare canvas#mf{max-width:none;max-height:none;border-radius:0;box-shadow:none;background:none}
    h1{font-size:13px;font-weight:500;margin:0;opacity:.8}</style>`);

  const mount = () => {
    if (bare) document.body.classList.add('bare');
    document.body.insertAdjacentHTML('beforeend', `<h1>${cfg.title || document.title || 'Motion Forge film'} · ${W}x${H} · ${FPS}fps · ${DUR}s</h1>`);
    const wrap = document.createElement('div'); wrap.id = 'mfwrap'; wrap.appendChild(cv); document.body.appendChild(wrap);
    document.body.insertAdjacentHTML('beforeend', `<div class="mfbar"><button id="mfplay">▶ play with sound</button><button id="mfsilent">▶ silent</button>
      <input id="mfscrub" type="range" min="0" value="0"><span id="mftc">0.00s · f0</span>
      <button id="mfspeed">1x</button><button id="mfloop">loop: on</button><button id="mfsafe">safe zones</button></div>
      <div class="mfhint">space = play/pause · ←/→ = one frame · shift+←/→ = one second · Motion Forge</div>`);
  };

  // --- one frame ---------------------------------------------------------------
  const frame = i => {
    i = Math.max(0, Math.min(N - 1, i | 0));
    const seeded = rng(0x51f15e ^ (i * 2654435761));
    Math.random = seeded;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.clearRect(0, 0, OUT_W, OUT_H);
    ctx.setTransform(S, 0, 0, S, 0, 0);
    if (cfg.bg) { ctx.fillStyle = cfg.bg; ctx.fillRect(0, 0, W, H); }
    ctx.save(); cfg.draw(ctx, i / FPS, i); ctx.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };
  // contact sheet of frames (for --grid / --strip)
  const sheet = (idx, cw) => {
    const ch = Math.round(cw * H / W), cols = Math.min(W >= H ? 4 : 6, idx.length), rows = Math.ceil(idx.length / cols);
    const g = mkCanvas(cols * cw, rows * ch), q = g.getContext('2d'); q.fillStyle = '#000'; q.fillRect(0, 0, g.width, g.height);
    idx.forEach((f, k) => { frame(f); const x = (k % cols) * cw, y = Math.floor(k / cols) * ch; q.drawImage(cv, x, y, cw, ch);
      q.fillStyle = 'rgba(0,0,0,.65)'; q.fillRect(x, y, 92, 18); q.fillStyle = '#fff'; q.font = '12px monospace'; q.fillText(`${(f / FPS).toFixed(2)}s f${f}`, x + 4, y + 13); });
    return g;
  };
  // tiny luma signature for QA (frozen / blank / flash detection)
  const statCv = mkCanvas(48, Math.max(8, Math.round(48 * H / W))), statG = statCv.getContext('2d', { willReadFrequently: true });
  const stats = i => {
    frame(i); statG.clearRect(0, 0, statCv.width, statCv.height); statG.drawImage(cv, 0, 0, statCv.width, statCv.height);
    const d = statG.getImageData(0, 0, statCv.width, statCv.height).data, sig = []; let sum = 0, alpha = 0;
    for (let k = 0; k < d.length; k += 4) { const l = (.2126 * d[k] + .7152 * d[k + 1] + .0722 * d[k + 2]) * d[k + 3] / 255; sig.push(Math.round(l)); sum += l; alpha += d[k + 3]; }
    return { luma: sum / sig.length, alpha: alpha / sig.length, sig };
  };

  (async () => {
    mount();
    await _loadFonts(cfg.fonts || 'all');
    if (cfg.setup) await cfg.setup();
    window.__meta = { N, fps: FPS, dur: DUR, W, H, outW: OUT_W, outH: OUT_H, title: cfg.title || '', alpha: !cfg.bg, holds: cfg.holds || [] };
    window.__frame = (i, type = 'image/png', q = .95) => { frame(i); return cv.toDataURL(type, q); };
    window.__grid = (n = 24, cw = 320) => sheet(Array.from({ length: n }, (_, k) => Math.round(k * (N - 1) / Math.max(1, n - 1))), cw).toDataURL('image/jpeg', .9);
    window.__strip = (a, n = 12, cw = 320) => sheet(Array.from({ length: n }, (_, k) => Math.min(N - 1, a + k)), cw).toDataURL('image/jpeg', .92);
    window.__stats = i => stats(i);
    // batch: stats for frames [a, b) with the luma signature packed as a latin1 string (fast over CDP)
    window.__statsRange = (a, b) => { const out = []; for (let i = a; i < b; i++) { const s = stats(i); out.push({ luma: s.luma, alpha: s.alpha, sig: String.fromCharCode(...s.sig) }); } return out; };
    window.__wav = async () => {
      if (!cfg.score || typeof audioKit === 'undefined') return null;
      const oac = new OfflineAudioContext(2, Math.ceil(48000 * DUR), 48000);
      const A = audioKit(oac, 0, oac.destination, { ...(cfg.audio || {}), dur: DUR });
      cfg.score(A); A.finish && A.finish();
      return wavB64(await oac.startRendering());
    };

    // --- live player ------------------------------------------------------
    const scrub = document.getElementById('mfscrub'), tc = document.getElementById('mftc');
    const bPlay = document.getElementById('mfplay'), bSilent = document.getElementById('mfsilent'), bSpeed = document.getElementById('mfspeed'), bLoop = document.getElementById('mfloop'), bSafe = document.getElementById('mfsafe');
    scrub.max = N - 1;
    let cur = _qs.has('frame') ? +_qs.get('frame') : 0, ac = null, raf = 0, playing = false, speed = 1, looping = true, t0Wall = 0, f0 = 0;
    const show = f => { cur = f; frame(f); scrub.value = f; tc.textContent = `${(f / FPS).toFixed(2)}s · f${f}`; };
    const stop = () => { playing = false; if (ac) { ac.close(); ac = null; } cancelAnimationFrame(raf); bPlay.textContent = '▶ play with sound'; bSilent.textContent = '▶ silent'; };
    const tick = () => {
      if (!playing) return;
      const el = ac ? (ac.currentTime - t0Wall) : (performance.now() / 1000 - t0Wall) * speed;
      let f = f0 + Math.floor(el * FPS);
      if (f >= N) { if (looping && !ac) { t0Wall = performance.now() / 1000; f0 = 0; f = 0; } else { show(N - 1); return stop(); } }
      if (f !== cur) show(f);
      raf = requestAnimationFrame(tick);
    };
    const play = withSound => {
      if (playing) return stop();
      playing = true; f0 = cur >= N - 1 ? 0 : cur;
      if (withSound && cfg.score && typeof audioKit !== 'undefined') {
        ac = new AudioContext(); const start = ac.currentTime + .12; t0Wall = start;
        const A = audioKit(ac, start - f0 / FPS, ac.destination, { ...(cfg.audio || {}), dur: DUR, from: f0 / FPS });
        cfg.score(A); A.finish && A.finish(); bPlay.textContent = '■ stop';
      } else { t0Wall = performance.now() / 1000; bSilent.textContent = '■ stop'; }
      tick();
    };
    bPlay.onclick = () => play(true); bSilent.onclick = () => play(false);
    bSpeed.onclick = () => { speed = speed === 1 ? .5 : speed === .5 ? .25 : 1; bSpeed.textContent = speed + 'x'; };
    bLoop.onclick = () => { looping = !looping; bLoop.textContent = 'loop: ' + (looping ? 'on' : 'off'); };
    bSafe.onclick = () => { const s = document.getElementById('safe') || _safeOverlay(); s.style.display = s.style.display === 'block' ? 'none' : 'block'; };
    scrub.oninput = () => { stop(); show(+scrub.value); };
    window.addEventListener('keydown', e => {
      if (e.code === 'Space') { e.preventDefault(); play(true); }
      if (e.code === 'ArrowRight') { stop(); show(Math.min(N - 1, cur + (e.shiftKey ? FPS : 1))); }
      if (e.code === 'ArrowLeft') { stop(); show(Math.max(0, cur - (e.shiftKey ? FPS : 1))); }
    });
    show(cur);
    window.__ready = true;
  })().catch(e => { window.__error = String(e && e.stack || e); console.error(e); document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f66">${window.__error}</pre>`); });
}

// platform safe zones (9:16 reels UI, 16:9 title safe) drawn over the preview only
function _safeOverlay() {
  const { W, H, S, OUT_W, OUT_H } = MF;
  const s = document.createElement('canvas'); s.id = 'safe'; s.width = OUT_W; s.height = OUT_H;
  s.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:none';
  const g = s.getContext('2d'); g.scale(S, S); g.strokeStyle = 'rgba(255,80,80,.8)'; g.lineWidth = 2 / S; g.setLineDash([12, 8]);
  if (H > W) { g.strokeRect(W * .06, H * .12, W * .74, H * .64); g.fillStyle = 'rgba(255,80,80,.12)'; g.fillRect(0, H * .8, W, H * .2); g.fillRect(W * .84, H * .45, W * .16, H * .35); }
  else { g.strokeRect(W * .05, H * .05, W * .9, H * .9); g.strokeStyle = 'rgba(80,200,255,.8)'; g.strokeRect(W * .1, H * .1, W * .8, H * .8); }
  document.getElementById('mfwrap').appendChild(s); return s;
}

// 16-bit stereo PCM WAV -> base64 (render.mjs reads window.__wav)
function wavB64(buf) {
  const n = buf.length, sr = buf.sampleRate, ab = new ArrayBuffer(44 + n * 4), v = new DataView(ab);
  const ws = (o, s) => { for (let k = 0; k < s.length; k++) v.setUint8(o + k, s.charCodeAt(k)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); ws(8, 'WAVE'); ws(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, n * 4, true);
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
  for (let k = 0, o = 44; k < n; k++, o += 4) { v.setInt16(o, Math.max(-1, Math.min(1, L[k])) * 32767, true); v.setInt16(o + 2, Math.max(-1, Math.min(1, R[k])) * 32767, true); }
  const u = new Uint8Array(ab); let b = ''; for (let k = 0; k < u.length; k += 32768) b += String.fromCharCode.apply(null, u.subarray(k, k + 32768)); return btoa(b);
}
