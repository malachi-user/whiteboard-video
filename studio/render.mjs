#!/usr/bin/env node
// ============================================================================
// render.mjs · Motion Forge · turns one film HTML into an MP4 (or frames, sheets, QA).
//
//   node render.mjs films/my.html                   full render -> out/my.mp4 (score mixed, -14 LUFS)
//   node render.mjs films/my.html --grid 24         contact sheet -> out/my-grid.jpg
//   node render.mjs films/my.html --strip 40,12     12 consecutive frames from f40 -> out/my-strip-40.jpg
//   node render.mjs films/my.html --only 0,45,90    full-size PNGs -> out/my-frames/
//   node render.mjs films/my.html --qa              frozen / blank / flash / loudness report -> out/my-qa.json
//
// options: --width 960 (draft res) · --workers 4 · --crf 17 · --from 0 --to 120 (frame range)
//          --alpha (ProRes 4444 .mov with transparency, film bg:null) · --keep-frames · --no-audio
//          --gif (also write a 540px GIF preview) · --out DIR
// Needs Node 22+, Google Chrome (or CHROME=/path), ffmpeg on PATH. Frames stream straight into
// ffmpeg through a pipe: nothing big is written to disk.
// ============================================================================
import puppeteer from 'puppeteer-core';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const file = argv.find(a => a.endsWith('.html'));
if (!file || argv.includes('--help')) {
  console.log(readFileSync(new URL(import.meta.url)).toString().split('\n').slice(1, 17).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(file ? 0 : 1);
}
const opt = k => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const has = k => argv.includes(k);
const name = path.basename(file, '.html');
const out = path.resolve(opt('--out') || path.join(path.dirname(path.resolve(file)), '..', 'out'));
mkdirSync(out, { recursive: true });
const tmp = path.join(out, `.tmp-${name}`);

const chrome = process.env.CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find(existsSync);
if (!chrome) { console.error('Chrome not found. Set CHROME=/path/to/chrome'); process.exit(1); }
const ffmpegOk = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();

const mode = has('--grid') ? 'grid' : has('--strip') ? 'strip' : has('--only') ? 'only' : has('--qa') ? 'qa' : 'render';
const width = opt('--width') || (mode === 'qa' ? '480' : null);
const url = pathToFileURL(path.resolve(file)); url.searchParams.set('bare', '1'); if (width) url.searchParams.set('w', width);
const b64buf = d => Buffer.from(d.slice(d.indexOf(',') + 1), 'base64');
const t00 = Date.now();

const browser = await puppeteer.launch({
  executablePath: chrome, headless: true,
  args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  protocolTimeout: 600000,
});
const errors = [];
async function openPage() {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url.href, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true || !!window.__error', { timeout: 180000, polling: 100 });
  const err = await page.evaluate(() => window.__error);
  if (err) throw new Error(err);
  return page;
}

let meta;
try {
  const p0 = await openPage();
  meta = await p0.evaluate(() => window.__meta);
  if (errors.length) throw new Error(errors.join('\n'));
  console.log(`${name}: ${meta.N} frames @ ${meta.fps} fps · ${meta.dur}s · world ${meta.W}x${meta.H} · out ${meta.outW}x${meta.outH}`);

  if (mode === 'grid') {
    const n = +opt('--grid') || 24;
    writeFileSync(path.join(out, `${name}-grid.jpg`), b64buf(await p0.evaluate(n => window.__grid(n), n)));
    console.log(`-> ${path.join(out, `${name}-grid.jpg`)}`);
  } else if (mode === 'strip') {
    const [a, n = 12] = opt('--strip').split(',').map(Number);
    writeFileSync(path.join(out, `${name}-strip-${a}.jpg`), b64buf(await p0.evaluate((a, n) => window.__strip(a, n), a, n)));
    console.log(`-> ${path.join(out, `${name}-strip-${a}.jpg`)}`);
  } else if (mode === 'only') {
    const dir = path.join(out, `${name}-frames`); mkdirSync(dir, { recursive: true });
    for (const i of opt('--only').split(',').map(Number)) writeFileSync(path.join(dir, `${String(i).padStart(5, '0')}.png`), b64buf(await p0.evaluate(i => window.__frame(i), i)));
    console.log(`-> ${dir}`);
  } else if (mode === 'qa') {
    await qa(p0);
  } else {
    await render(p0);
  }
  if (errors.length) console.warn('page errors:\n' + errors.slice(0, 5).join('\n'));
} catch (e) {
  console.error('FAILED:', e.message || e); process.exitCode = 1;
} finally { await browser.close(); rmSync(tmp, { recursive: true, force: true }); }

// ---------------------------------------------------------------------------------
async function pages(k, p0) { const ps = [p0]; for (let i = 1; i < k; i++) ps.push(await openPage()); return ps; }

async function render(p0) {
  if (!ffmpegOk) throw new Error('ffmpeg not found on PATH');
  mkdirSync(tmp, { recursive: true });
  const from = +(opt('--from') || 0), to = Math.min(meta.N, +(opt('--to') || meta.N));
  const K = Math.max(1, +(opt('--workers') || Math.min(4, Math.max(1, Math.floor(os.cpus().length / 2)))));
  const ps = await pages(K, p0);
  const alpha = has('--alpha');
  const vtmp = path.join(tmp, alpha ? 'video.mov' : 'video.mp4');
  const keep = has('--keep-frames') ? path.join(out, `${name}-frames`) : null; if (keep) { rmSync(keep, { recursive: true, force: true }); mkdirSync(keep, { recursive: true }); }
  const enc = alpha
    ? ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le']
    : ['-c:v', 'libx264', '-preset', 'medium', '-crf', opt('--crf') || '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(meta.fps), '-i', '-', ...enc, vtmp], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ffDone = new Promise((res, rej) => ff.on('close', c => c === 0 ? res() : rej(new Error('ffmpeg exited ' + c))));
  const write = buf => new Promise(res => ff.stdin.write(buf) ? res() : ff.stdin.once('drain', res));
  const t0 = Date.now(); let done = 0;
  for (let a = from; a < to; a += K) {
    const idx = []; for (let i = a; i < Math.min(to, a + K); i++) idx.push(i);
    const bufs = await Promise.all(idx.map((i, k) => ps[k].evaluate(i => window.__frame(i), i).then(b64buf)));
    if (errors.length) throw new Error(`frame ${a}: ${errors.join('\n')}`);
    for (let k = 0; k < bufs.length; k++) { await write(bufs[k]); if (keep) writeFileSync(path.join(keep, `${String(idx[k]).padStart(5, '0')}.png`), bufs[k]); }
    done += idx.length;
    if (done % (meta.fps * 2) < K || done === to - from) process.stdout.write(`  ${done}/${to - from} frames · ${((Date.now() - t0) / done).toFixed(0)} ms/frame (${K} workers)\r`);
  }
  ff.stdin.end(); await ffDone; console.log('');

  const dest = path.join(out, `${name}${alpha ? '.mov' : '.mp4'}`);
  const dur = String((to - from) / meta.fps);
  let wavB = null;
  if (!has('--no-audio')) { await p0.bringToFront(); wavB = await p0.evaluate(async () => window.__wav ? await window.__wav() : null); }
  if (wavB) {
    const wav = path.join(tmp, 'score.wav'); writeFileSync(wav, Buffer.from(wavB, 'base64'));
    const norm = path.join(tmp, 'score-norm.wav'); loudnorm(wav, norm, from / meta.fps, dur);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', vtmp, '-i', norm, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', alpha ? 'pcm_s16le' : 'aac', ...(alpha ? [] : ['-b:a', '256k']), '-t', dur, dest]);
    writeFileSync(path.join(out, `${name}.wav`), readFileSync(norm));
  } else execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', vtmp, '-c', 'copy', dest]);
  if (has('--gif')) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', dest, '-vf', `fps=15,scale=${meta.W >= meta.H ? 540 : 360}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160[p];[b][p]paletteuse=dither=sierra2_4a`, path.join(out, `${name}.gif`)]);
  const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'compact', dest]).toString().trim().split('\n').join(' | ');
  console.log(`-> ${dest}\n   ${probe}\n   ${((Date.now() - t00) / 1000).toFixed(1)}s total`);
}

// two-pass EBU R128 to -14 LUFS / -1 dBTP (streaming platforms level)
function loudnorm(src, dst, ss = 0, dur = null) {
  const trim = ['-ss', String(ss), ...(dur ? ['-t', dur] : [])];
  const m = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...trim, '-i', src, '-af', 'loudnorm=I=-14:TP=-1:LRA=11:print_format=json', '-f', 'null', '-'], { encoding: 'utf8' }).stderr || '';
  let j = null; try { j = JSON.parse(m.slice(m.lastIndexOf('{'), m.lastIndexOf('}') + 1)); } catch { }
  const silent = !j || !isFinite(+j.input_i) || +j.input_i < -70;
  const af = silent ? 'anull' : `loudnorm=I=-14:TP=-1:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...trim, '-i', src, '-af', `${af},aresample=48000`, '-c:a', 'pcm_s16le', dst]);
  return j;
}

async function qa(p0) {
  const K = Math.max(1, +(opt('--workers') || Math.min(4, Math.max(1, Math.floor(os.cpus().length / 2)))));
  const ps = await pages(K, p0);
  const st = new Array(meta.N);
  const t0 = Date.now(), chunk = Math.ceil(meta.N / K);
  const parts = await Promise.all(ps.map((p, k) => p.evaluate((a, b) => window.__statsRange(a, b), k * chunk, Math.min(meta.N, (k + 1) * chunk))));
  parts.forEach((arr, k) => arr.forEach((x, j) => { st[k * chunk + j] = { luma: x.luma, alpha: x.alpha, sig: Array.from(x.sig, ch => ch.charCodeAt(0)) }; }));
  const fps = meta.fps, inHold = f => (meta.holds || []).some(([a, b]) => f / fps >= a - 1e-6 && f / fps <= b + 1e-6);
  const diff = st.map((s, i) => i === 0 ? 99 : s.sig.reduce((acc, v, k) => acc + Math.abs(v - st[i - 1].sig[k]), 0) / s.sig.length);
  const runs = (pred, minSec) => { const out = []; let s = null; for (let i = 0; i <= meta.N; i++) { const on = i < meta.N && pred(i); if (on && s === null) s = i; if (!on && s !== null) { if ((i - s) / fps >= minSec) out.push([+(s / fps).toFixed(2), +(i / fps).toFixed(2)]); s = null; } } return out; };
  const frozen = runs(i => diff[i] < .12 && !inHold(i), 1.0);
  const blank = runs(i => (st[i].luma < 2 || st[i].luma > 252) && (meta.alpha ? st[i].alpha > 250 : true) && !inHold(i), .5);
  let flashes = 0; for (let i = 1; i < meta.N; i++) if (Math.abs(st[i].luma - st[i - 1].luma) > 80) flashes++;
  const flashRate = flashes / meta.dur;
  const f0 = st[0], f0var = f0.sig.reduce((a, v) => a + Math.abs(v - f0.luma), 0) / f0.sig.length;
  const report = {
    film: name, frames: meta.N, fps, dur: meta.dur, statsMs: Math.round((Date.now() - t0) / meta.N),
    frozenRuns: frozen, blankRuns: blank, bigLumaJumps: flashes, jumpsPerSecond: +flashRate.toFixed(2),
    firstFrameDetail: +f0var.toFixed(1), meanMotion: +(diff.slice(1).reduce((a, b) => a + b, 0) / (meta.N - 1)).toFixed(2),
    audio: null, verdict: [],
  };
  if (!has('--no-audio') && ffmpegOk) {
    await p0.bringToFront();
    const wavB = await p0.evaluate(async () => window.__wav ? await window.__wav() : null);
    if (wavB) {
      mkdirSync(tmp, { recursive: true }); const wav = path.join(tmp, 'qa.wav'); writeFileSync(wav, Buffer.from(wavB, 'base64'));
      const e = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', wav, '-af', 'ebur128=peak=true,silencedetect=noise=-50dB:d=1', '-f', 'null', '-'], { encoding: 'utf8' }).stderr || '';
      const I = +(e.match(/I:\s+(-?[\d.]+) LUFS/g) || []).pop()?.match(/-?[\d.]+/)[0];
      const tp = +(e.match(/Peak:\s+(-?[\d.]+) dBFS/g) || []).pop()?.match(/-?[\d.]+/)[0];
      const sil = [...e.matchAll(/silence_start: (-?[\d.]+)[\s\S]*?silence_end: ([\d.]+)/g)].map(m => [+(+m[1]).toFixed(2), +(+m[2]).toFixed(2)]);
      report.audio = { rawIntegratedLUFS: I, rawTruePeak: tp, silences: sil, note: 'render.mjs normalizes to -14 LUFS; raw level only needs to be sane (-40..-8)' };
    } else report.audio = 'film has no score';
  }
  if (frozen.length) report.verdict.push(`FROZEN: ${frozen.map(r => r.join('-') + 's').join(', ')} (add motion, or declare holds: [[a,b]] if intended)`);
  if (blank.length) report.verdict.push(`BLANK: ${blank.map(r => r.join('-') + 's').join(', ')}`);
  if (flashRate > 3) report.verdict.push(`FLASH RISK: ${flashRate.toFixed(1)} big luma jumps per second (keep under 3/s, photosensitive viewers)`);
  if (f0var < 4) report.verdict.push('THUMBNAIL: frame 0 is nearly flat. Frame 0 must already show the subject.');
  if (report.audio && report.audio.silences && report.audio.silences.some(([a, b]) => b - a > 1.5 && a > .2)) report.verdict.push(`AUDIO GAP: ${report.audio.silences.map(r => r.join('-')).join(', ')}`);
  if (report.meanMotion < .4) report.verdict.push(`LOW MOTION: mean frame difference ${report.meanMotion}. Probably reads as a slideshow.`);
  if (!report.verdict.length) report.verdict.push('PASS');
  writeFileSync(path.join(out, `${name}-qa.json`), JSON.stringify(report, null, 1));
  writeFileSync(path.join(out, `${name}-grid.jpg`), b64buf(await p0.evaluate(() => window.__grid(24, 240))));
  console.log(JSON.stringify({ ...report, audio: report.audio && report.audio.rawIntegratedLUFS !== undefined ? { LUFS: report.audio.rawIntegratedLUFS, peak: report.audio.rawTruePeak, silences: report.audio.silences.length } : report.audio }, null, 1));
  console.log(`-> ${path.join(out, `${name}-qa.json`)} + ${name}-grid.jpg`);
}
