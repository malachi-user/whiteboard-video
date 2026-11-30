import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
const p = await b.newPage(); p.on('pageerror', e => console.log('PAGEERR', e.message));
await p.goto('file://' + process.cwd() + '/' + process.argv[2] + '?render=1&width=540');
for (let i = 0; i < 90; i++) { const r = await p.evaluate(() => window.__ready || window.__error); if (r) break; await new Promise(r => setTimeout(r, 1000)); }
console.log(await p.evaluate(() => JSON.stringify({ A: __wbTimes.A, B: __wbTimes.B, C: __wbTimes.C, D: __wbTimes.D, dur: __wbTimes.dur })));
await b.close();
