// dump diff overlays (new ink red, pen green) for given frames. usage: node dev/wb-sync-frames.mjs film.html outdir f1 f2 ...
import puppeteer from 'puppeteer-core'; import fs from 'fs';
const [file, outdir, ...frames] = process.argv.slice(2); fs.mkdirSync(outdir, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
const p = await b.newPage();
await p.goto('file://' + process.cwd() + '/' + file + '?render=1&width=540&nohand=1');
for (let i = 0; i < 90; i++) { const r = await p.evaluate(() => window.__ready || window.__error); if (r) break; await new Promise(r => setTimeout(r, 1000)); }
for (const f of frames.map(Number)) {
  const url = await p.evaluate((i) => {
    const M = window.__meta, sc = M.outW / M.W, cv = document.querySelector('canvas');
    const o = document.createElement('canvas'); o.width = M.outW; o.height = M.outH; const g = o.getContext('2d');
    window.__frame(i - 1); g.drawImage(cv, 0, 0, M.outW, M.outH); const A = g.getImageData(0, 0, M.outW, M.outH);
    window.__frame(i); g.drawImage(cv, 0, 0, M.outW, M.outH); const B = g.getImageData(0, 0, M.outW, M.outH);
    for (let k = 0; k < A.data.length; k += 4) { const d = Math.abs(A.data[k] - B.data[k]) + Math.abs(A.data[k+1] - B.data[k+1]) + Math.abs(A.data[k+2] - B.data[k+2]);
      if (d > 60) { B.data[k] = 255; B.data[k+1] = 0; B.data[k+2] = 0; } else { B.data[k] = 255 - (255 - B.data[k]) * .35; B.data[k+1] = 255 - (255 - B.data[k+1]) * .35; B.data[k+2] = 255 - (255 - B.data[k+2]) * .35; } }
    g.putImageData(B, 0, 0); const [x, y] = window.__wbPen(i / M.fps).map(v => v * sc);
    g.strokeStyle = '#0a0'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 10, 0, 7); g.stroke();
    const [x0, y0] = window.__wbPen((i - 1) / M.fps).map(v => v * sc); g.strokeStyle = '#0a0'; g.setLineDash([4,4]); g.beginPath(); g.arc(x0, y0, 7, 0, 7); g.stroke();
    return o.toDataURL('image/png');
  }, f);
  fs.writeFileSync(`${outdir}/f${f}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
await b.close();
