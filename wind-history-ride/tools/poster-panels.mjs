// tools/poster-panels.mjs — render every era panel as a hi-res still for the poster.
//
//   node tools/poster-panels.mjs --k 2 --lang zh --out out/poster/zh        2000x2000 PNGs
//   node tools/poster-panels.mjs --k 2 --lang en --out out/poster/en        in-panel labels in English
//   node tools/poster-panels.mjs --k 1 --log                                list the CJK strings each panel draws
//   options: --lt 4 (local time in the era, s)  --only id,id  --jpeg 0.93
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startServer, ROOT } from './serve.mjs';
import { installShim } from './hires-shim.js';
import { PANEL_TEXT_EN, PANEL_TIMES } from './poster-data.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const argv = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : dflt;
};
const K = Number(opt('k', 2));
const lang = opt('lang', 'zh');
const out = opt('out', `out/poster/${lang}`);
const defaultLt = Number(opt('lt', 4));
const only = opt('only', '');
const jpegQ = argv.includes('--jpeg') ? Number(opt('jpeg', 0.93)) : 0;
const log = argv.includes('--log');

const { server, port } = await startServer(ROOT, 0);
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 });
fs.mkdirSync(out, { recursive: true });
const errors = [];
let ids = null;
const textLog = {};
const misses = {};

async function openPage(dict) {
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(`(${installShim.toString()})(${JSON.stringify({ K, dict, log })})`);
  await page.goto(`http://127.0.0.1:${port}/render.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WIND_READY__ === true, null, { timeout: 60000 });
  return page;
}

{
  const page = await openPage(null);
  ids = await page.evaluate(() => window.__WIND_SCENES__.map((s) => s.id));
  await page.close();
}
if (only) ids = ids.filter((id) => only.split(',').includes(id));

for (const id of ids) {
  // a fresh page per panel keeps the baked hi-res caches of one scene from piling up
  const dict = lang === 'en' ? PANEL_TEXT_EN[id] || {} : null;
  const page = await openPage(dict);
  const lt = PANEL_TIMES[id] ?? defaultLt;
  const t0 = Date.now();
  const b64 = await page.evaluate(
    async ([sid, l, q]) => {
      window.__TEXT_LOG__.clear();
      window.__TEXT_MISSES__.clear();
      await window.renderPanelAt(sid, l, 500, { withFrame: true });
      const c = document.querySelector('#canvas-host canvas');
      return (q ? c.toDataURL('image/jpeg', q) : c.toDataURL('image/png')).split(',')[1];
    },
    [id, lt, jpegQ],
  );
  const file = path.join(out, `${id}.${jpegQ ? 'jpg' : 'png'}`);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  const info = await page.evaluate(() => ({ log: [...window.__TEXT_LOG__], miss: [...window.__TEXT_MISSES__] }));
  if (info.log.length) textLog[id] = info.log;
  if (info.miss.length) misses[id] = info.miss;
  console.log(`wrote ${file}  (${Date.now() - t0} ms)`);
  await page.close();
}

// the neutral "wall" rider, on a transparent background, for the poster's closing card
if (!only) {
  const page = await openPage(null);
  const b64 = await page.evaluate(() => {
    const kit = window.__WIND_KIT__;
    const c = document.createElement('canvas');
    c.width = 520;
    c.height = 420;
    const g = c.getContext('2d');
    const rig = kit.computeRiderRig({ x: 250, y: 390, pedalAngle: 0.9, speedScale: 1, time: 5, worldX: 250, pinwheelAngle: 0.5 });
    kit.drawRider(g, rig, {
      plumage: '#efe9dc',
      plumageShade: '#cfc6b3',
      frame: '#8a7a62',
      frameShade: '#7a6b55',
      outline: '#2a251f',
      pinwheel: { type: 'paper', colors: ['#d9cdb2', '#b8a88a', '#d9cdb2', '#b8a88a'] },
    });
    return c.toDataURL('image/png').split(',')[1];
  });
  fs.writeFileSync(path.join(out, '_rider.png'), Buffer.from(b64, 'base64'));
  await page.close();
}

if (log) fs.writeFileSync(path.join(out, 'text-log.json'), JSON.stringify(textLog, null, 1));
if (Object.keys(misses).length) console.log('untranslated in-panel strings:', JSON.stringify(misses, null, 1));
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors');
await browser.close();
server.close();
