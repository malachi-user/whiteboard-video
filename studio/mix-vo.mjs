// mix-vo.mjs · lay approved narration WAVs over a rendered Motion Forge film.
// usage: node mix-vo.mjs films/<name>.html audio/<dir> [--duck-db -8] [--bed-gain 0.7]
// Reads `const VO = [...]` (valid JSON: id, at, tempo) from the film, time-stretches each line with
// atempo (pitch preserved), places it at `at`, ducks the music/SFX bed by duck-db inside every line
// (80ms attack, 250ms release), mixes, and normalizes to -14 LUFS / -1.5 dBTP (two-pass; AAC adds ~0.3).
// Input: out/<name>.mp4 + out/<name>.wav from render.mjs. Output replaces out/<name>.mp4 audio.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';

const [film, dir] = process.argv.slice(2);
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? +process.argv[i + 1] : d; };
const duckDb = arg('--duck-db', -8), bedGain = arg('--bed-gain', 0.7);
const name = path.basename(film, '.html');
const html = readFileSync(film, 'utf8');
const VO = JSON.parse(html.match(/const VO = (\[.*?\]);/s)[1]);
const out = 'out', tmp = path.join(out, `.${name}-vo-tmp`);
execFileSync('mkdir', ['-p', tmp]);
const probeDur = f => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString();
const filmDur = probeDur(path.join(out, `${name}.mp4`));

// 1) voice track: per line atempo + level match via ffmpeg, then sample-accurate placement in JS
// (an adelay/amix graph dropped the leading silence and shifted every line 0.4s early)
const SR = 48000, LINE_LUFS = -16;
const total = new Float32Array(Math.ceil(filmDur * SR));
const report = VO.map(v => {
  const src = path.join(dir, `${v.id}.wav`);
  // optional fixed gainDb (e.g. pieces cut from one line keep the parent line's gain)
  const e = v.gainDb == null && spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', src, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const I = v.gainDb != null ? LINE_LUFS - v.gainDb : +e.slice(e.lastIndexOf('Integrated loudness')).match(/I:\s+(-?[\d.]+)/)[1];
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', src, '-af', `aresample=${SR},atempo=${v.tempo},volume=${(LINE_LUFS - I).toFixed(2)}dB`, '-ac', '1', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  const pcm = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  const at = Math.round(v.at * SR);
  for (let k = 0; k < pcm.length && at + k < total.length; k++) total[at + k] += pcm[k];
  return { id: v.id, start: v.at, end: +(v.at + pcm.length / SR).toFixed(3), gainDb: +(LINE_LUFS - I).toFixed(2) };
});
const voRaw = path.join(tmp, 'vo-raw.wav');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-af', 'pan=stereo|c0=c0|c1=c0', '-c:a', 'pcm_s16le', voRaw],
  { input: Buffer.from(total.buffer) });

// 2) bed ducking envelope
const g = Math.pow(10, duckDb / 20);
const win = report.map(r => `clip((t-${(r.start - .08).toFixed(3)})/0.08,0,1)*clip((${(r.end + .25).toFixed(3)}-t)/0.25,0,1)`).join('+');
const duckExpr = `1-${(1 - g).toFixed(4)}*min(1,${win})`;

// 3) mix: voice dominant over ducked bed
const mixed = path.join(tmp, 'mix.wav');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(out, `${name}.wav`), '-i', voRaw, '-filter_complex',
  `[0:a]aresample=48000,volume='${duckExpr}':eval=frame,volume=${bedGain}[bed];[1:a]volume=1.0[v];[bed][v]amix=inputs=2:normalize=0:duration=first[m]`,
  '-map', '[m]', '-c:a', 'pcm_s16le', mixed]);

// 4) two-pass loudnorm -14 LUFS / -1.5 dBTP
const m = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', mixed, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const j = JSON.parse(m.slice(m.lastIndexOf('{'), m.lastIndexOf('}') + 1));
const norm = path.join(tmp, 'mix-norm.wav');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', mixed, '-af', `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aresample=48000`, '-c:a', 'pcm_s16le', norm]);

// 5) mux
const dst = path.join(out, `${name}.mp4`), tmpMp4 = path.join(tmp, 'final.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', dst, '-i', norm, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-t', String(filmDur), '-movflags', '+faststart', tmpMp4]);
renameSync(tmpMp4, dst);
writeFileSync(path.join(out, `${name}-vo-lines.json`), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ lines: report, duckDb, bedGain, preNorm: { I: j.input_i, TP: j.input_tp } }, null, 1));
console.log('->', dst);
