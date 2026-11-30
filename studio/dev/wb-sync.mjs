// Whiteboard hand/ink sync checker: renders the board without the hand, finds ink that appears each frame,
// and flags ink that shows up far from the pen point. usage: node dev/wb-sync.mjs films/X.html [thresholdPx]
import puppeteer from 'puppeteer-core';
const file = process.argv[2], TH = +(process.argv[3] || 90);
const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
const p = await b.newPage();
p.on('pageerror', e => console.log('PAGEERR', e.message));
await p.goto('file://' + process.cwd() + '/' + file + '?render=1&width=540&nohand=1');
for (let i = 0; i < 90; i++) { const r = await p.evaluate(() => window.__ready || window.__error); if (r) { if (typeof r === 'string') { console.log(r); process.exit(1); } break; } await new Promise(r => setTimeout(r, 1000)); }
const res = await p.evaluate((TH) => {
  const M = window.__meta, T = window.__wbTimes, sc = M.outW / M.W;
  const sx = document.createElement('canvas'); sx.width = M.outW; sx.height = M.outH; const g = sx.getContext('2d', { willReadFrequently: true });
  const inPan = t => T.pans.some(([a, b]) => t > a - .05 && t < b + .05);
  const grab = i => { window.__frame(i, 'image/jpeg', .1); g.drawImage(document.querySelector('canvas'), 0, 0, M.outW, M.outH); return g.getImageData(0, 0, M.outW, M.outH).data; };
  let prev = grab(0); const bad = [];
  const end = Math.round(T.D[1] * M.fps) + 4;
  for (let i = 1; i < Math.min(M.N, end); i++) {
    const cur = grab(i), t = i / M.fps;
    if (inPan(t)) { prev = cur; continue; }
    const [px, py] = window.__wbPen(t).map(v => v * sc);
    let far = 0, maxD = 0;
    for (let y = 0; y < M.outH; y += 2) for (let x = 0; x < M.outW; x += 2) {
      const k = (y * M.outW + x) * 4, d = Math.abs(cur[k] - prev[k]) + Math.abs(cur[k + 1] - prev[k + 1]) + Math.abs(cur[k + 2] - prev[k + 2]);
      if (d < 60) continue;
      const dist = Math.hypot(x - px, y - py) / sc;
      if (dist > TH) { far++; if (dist > maxD) maxD = dist; }
    }
    if (far > 6) { const act = T.acts.find(a => t >= a[2] - .02 && t <= a[3] + .5); bad.push([i, +t.toFixed(2), far, Math.round(maxD), act ? act[0] + ':' + act[1] : '-']); }
    prev = cur;
  }
  return bad;
}, TH);
console.log('frames with ink far from pen (frame, t, samples, maxDist, act):', res.length);
for (const r of res) console.log(JSON.stringify(r));
await b.close();
