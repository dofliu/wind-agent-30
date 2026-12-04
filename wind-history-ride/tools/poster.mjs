// tools/poster.mjs — printable landscape poster (PDF) of the 20 era stills.
//
//   node tools/poster.mjs                    both languages -> out/poster/riding-the-wind-poster-{zh,en}.pdf
//   node tools/poster.mjs --lang en          one language
//   node tools/poster.mjs --reuse            keep the panel stills already in out/poster/<lang>/
//   options: --k 2 (still resolution multiplier: 2 -> 2000 px panels, ~335 dpi at A0)
//            --jpeg 0.95 (still quality inside the PDF)   --png (also write a preview PNG)
//
// The page is A0 landscape (1189 x 841 mm). Text, frames and rules are vector, so the PDF
// can be printed at any size with the same proportions (A1, A2, A3 ...).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startServer, ROOT } from './serve.mjs';
import { ERAS } from '../src/data/eras.js';
import { ERAS_EN, POSTER_TEXT } from './poster-data.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const argv = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : dflt;
};
const langs = opt('lang', 'zh,en').split(',');
const K = opt('k', '2');
const Q = opt('jpeg', '0.95');
const reuse = argv.includes('--reuse');
const wantPng = argv.includes('--png');
const OUT = path.join(ROOT, 'out', 'poster');
const here = path.dirname(fileURLToPath(import.meta.url));

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const RULER_EN = { nile: '3200 BCE', persia: '10th c.' };

function posterHtml(lang) {
  const T = POSTER_TEXT[lang];
  const zh = lang === 'zh';
  const cards = ERAS.map((e, i) => {
    const num = String(i + 1).padStart(2, '0');
    const date = zh ? e.dateLabel : ERAS_EN[e.id].date;
    const caption = zh ? e.caption : ERAS_EN[e.id].caption;
    const title = zh
      ? `<h2>${esc(e.zh)}<span class="alt">${esc(e.en)}</span></h2>`
      : `<h2>${esc(e.en)}</h2>`;
    const medium = zh ? `${esc(e.style)} · ${esc(e.styleEn)}` : esc(e.styleEn);
    const accent = (e.frame && e.frame.accent) || '#8a6d3b';
    return `
    <article class="card" style="--accent:${accent}">
      <img src="./${lang}/${e.id}.jpg" alt="">
      <div class="placard">
        <div class="top"><span class="num">${num}</span><span class="date">${esc(date)}</span></div>
        ${title}
        <p class="cap">${esc(caption)}</p>
        <p class="medium"><b>${esc(T.medium)}</b>${medium}</p>
      </div>
    </article>`;
  }).join('');
  const ticks = ERAS.map((e) => `<li><i></i><span>${esc(zh ? e.ruler : RULER_EN[e.id] || e.ruler)}</span></li>`).join('');
  return `<!doctype html>
<html lang="${T.htmlLang}">
<head>
<meta charset="utf-8">
<title>${esc(T.title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@500;700;900&family=Noto+Sans+TC:wght@400;500;700&family=Noto+Sans:wght@400;500;700&family=Cormorant+Garamond:ital,wght@0,600;1,500;1,600&family=Playfair+Display:ital,wght@0,700;0,900;1,700&display=block">
<style>
  @page { size: 1189mm 841mm; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1189mm; height: 841mm; overflow: hidden; }
  body {
    position: relative;
    color: #efe9dc;
    font-family: "Noto Sans TC", "Noto Sans", sans-serif;
    background:
      repeating-linear-gradient(90deg, rgba(255,240,210,0.02) 0 34mm, rgba(255,240,210,0) 34mm 68mm),
      linear-gradient(180deg, #24211d 0%, #1c1a17 75%, #141210 100%);
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  body.en { font-family: "Noto Sans", "Noto Sans TC", sans-serif; }
  .page { position: absolute; inset: 26mm 30mm 22mm 30mm; display: flex; flex-direction: column; }

  header { height: 86mm; display: flex; align-items: flex-end; justify-content: space-between; gap: 30mm; padding-bottom: 9mm; border-bottom: 0.5mm solid rgba(233,196,106,0.75); }
  .brand h1 { font-family: "Noto Serif TC", serif; font-weight: 900; font-size: 50mm; line-height: 1; letter-spacing: 0.04em; color: #f4eedf; white-space: nowrap; }
  .en .brand h1 { font-family: "Playfair Display", serif; font-size: 46mm; letter-spacing: 0; }
  .brand .sub { margin-top: 6mm; font-size: 11.5mm; font-weight: 500; letter-spacing: 0.12em; color: #e9c46a; white-space: nowrap; }
  .en .brand .sub { letter-spacing: 0.02em; font-size: 11mm; }
  .intro { max-width: 450mm; text-align: right; }
  .intro .quote { font-family: "Noto Serif TC", serif; font-weight: 700; font-size: 11mm; line-height: 1.35; color: #f4eedf; }
  .en .intro .quote { font-family: "Cormorant Garamond", serif; font-style: italic; font-weight: 600; font-size: 13.5mm; line-height: 1.15; }
  .intro .lede { margin-top: 5mm; font-size: 6.3mm; line-height: 1.6; color: rgba(239,233,220,0.78); }
  .en .intro .lede { font-size: 6mm; line-height: 1.45; }

  .grid { position: relative; margin-top: 13mm; display: grid; grid-template-columns: repeat(7, 151.86mm); column-gap: 11mm; row-gap: 13mm; }
  /* the dashed "road" the rider follows, running behind every row of pictures */
  .road { position: absolute; left: -30mm; right: -30mm; height: 0; border-top: 0.7mm dashed rgba(190,170,140,0.5); }
  .card { position: relative; width: 151.86mm; }
  .card img { display: block; width: 151.86mm; height: 151.86mm; box-shadow: 0 2.2mm 5mm rgba(0,0,0,0.55); }
  .placard { margin-top: 3.2mm; height: 54mm; background: #efe9dc; color: #1e1b17; border-left: 2.4mm solid var(--accent); padding: 3.4mm 4mm 0 4.6mm; overflow: hidden; box-shadow: 0 1.2mm 3mm rgba(0,0,0,0.45); }
  .placard .top { display: flex; align-items: baseline; gap: 3.2mm; white-space: nowrap; }
  .placard .num { font-family: "Noto Serif TC", "Playfair Display", serif; font-weight: 900; font-size: 12.5mm; line-height: 1; }
  .placard .date { font-weight: 700; font-size: 7.2mm; color: var(--accent); filter: brightness(0.8) saturate(1.2); }
  .placard h2 { margin-top: 1.5mm; font-family: "Noto Serif TC", serif; font-weight: 900; font-size: 9.8mm; line-height: 1.2; white-space: nowrap; }
  .placard h2 .alt { margin-left: 3mm; font-family: "Cormorant Garamond", serif; font-style: italic; font-weight: 500; font-size: 6.2mm; color: #5d564b; }
  .en .placard h2 { font-family: "Playfair Display", serif; font-weight: 700; font-size: 7.8mm; letter-spacing: -0.01em; }
  .placard .cap { margin-top: 1.5mm; font-size: 5.4mm; line-height: 1.38; color: #2a2620; }
  .en .placard .cap { font-size: 4.7mm; line-height: 1.3; }
  .placard .medium { position: absolute; left: 7mm; right: 4mm; bottom: 2.8mm; font-size: 4mm; color: #6b6356; white-space: nowrap; overflow: hidden; }
  .placard .medium b { margin-right: 2mm; font-weight: 700; letter-spacing: 0.08em; color: #8a7f6c; }
  .en .placard .medium b { text-transform: uppercase; font-size: 3.3mm; letter-spacing: 0.14em; }

  .end { position: relative; width: 151.86mm; display: flex; flex-direction: column; }
  .end .wall { position: relative; height: 151.86mm; }
  .end .wall img { position: absolute; left: 4mm; top: -6.2mm; width: 150mm; }
  .end .say { height: 54mm; margin-top: 3.2mm; padding-left: 2mm; }
  .end h2 { font-family: "Noto Serif TC", serif; font-weight: 900; font-size: 10.5mm; line-height: 1.25; color: #f4eedf; }
  .en .end h2 { font-family: "Playfair Display", serif; font-weight: 700; font-size: 9mm; line-height: 1.15; }
  .end p { margin-top: 3mm; font-size: 4.6mm; line-height: 1.5; color: rgba(239,233,220,0.72); }
  .en .end p { font-size: 4.3mm; line-height: 1.38; }

  .ruler { position: relative; margin-top: 11mm; height: 20mm; list-style: none; display: grid; grid-template-columns: repeat(20, 1fr); }
  .ruler::before { content: ""; position: absolute; left: 0; right: 0; top: 3mm; border-top: 0.5mm solid rgba(233,196,106,0.8); }
  .ruler li { position: relative; text-align: center; }
  .ruler li i { position: absolute; left: 50%; top: 1.4mm; width: 3.2mm; height: 3.2mm; margin-left: -1.6mm; border-radius: 50%; background: #e9c46a; }
  .ruler li span { position: absolute; left: 0; right: 0; top: 9mm; font-size: 6mm; font-weight: 500; color: rgba(239,233,220,0.82); font-variant-numeric: tabular-nums; }

  footer { margin-top: auto; display: flex; justify-content: space-between; font-size: 4.4mm; letter-spacing: 0.04em; color: rgba(239,233,220,0.5); }
</style>
</head>
<body class="${lang}">
<div class="page">
  <header>
    <div class="brand">
      <h1>${esc(T.title)}</h1>
      <div class="sub">${esc(T.subtitle)}</div>
    </div>
    <div class="intro">
      <div class="quote">${esc(T.quote)}</div>
      <div class="lede">${esc(T.lede)}</div>
    </div>
  </header>
  <main class="grid">
    <div class="road" style="top:106.3mm"></div>
    <div class="road" style="top:328.36mm"></div>
    <div class="road" style="top:550.42mm"></div>
    ${cards}
    <article class="end">
      <div class="wall"><img src="./${lang}/_rider.png" alt=""></div>
      <div class="say">
        <h2>${esc(T.endTitle)}</h2>
        <p>${esc(T.endBody)}</p>
      </div>
    </article>
  </main>
  <ol class="ruler">${ticks}</ol>
  <footer><span>${esc(T.footL)}</span><span>${esc(T.footR)}</span></footer>
</div>
</body>
</html>`;
}

// 1. stills --------------------------------------------------------------------
for (const lang of langs) {
  const dir = path.join(OUT, lang);
  const have = reuse && ERAS.every((e) => fs.existsSync(path.join(dir, `${e.id}.jpg`))) && fs.existsSync(path.join(dir, '_rider.png'));
  if (have) continue;
  console.log(`rendering ${lang} stills at ${K}x ...`);
  const r = spawnSync(process.execPath, [path.join(here, 'poster-panels.mjs'), '--k', K, '--lang', lang, '--out', dir, '--jpeg', Q], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
}

// 2. pages -> PDF ----------------------------------------------------------------
const { server, port } = await startServer(ROOT, 0);
// unhinted, fractional text metrics on screen, so what we measure is what the PDF lays out
const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
for (const lang of langs) {
  fs.writeFileSync(path.join(OUT, `poster-${lang}.html`), posterHtml(lang));
  const page = await browser.newPage({ viewport: { width: 2247, height: 1589 }, deviceScaleFactor: 3 });
  const bad = [];
  page.on('requestfailed', (r) => bad.push(r.url()));
  await page.goto(`http://127.0.0.1:${port}/out/poster/poster-${lang}.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
  // titles that are too long for their placard: shrink the secondary title, then the title
  await page.evaluate(() => {
    const mm = 96 / 25.4;
    const textWidth = (el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return r.getBoundingClientRect().width;
    };
    document.querySelectorAll('.placard h2').forEach((h) => {
      const room = (h.parentElement.clientWidth - 8.6 * mm) * 0.985;
      const fit = (el, min) => {
        let size = parseFloat(getComputedStyle(el).fontSize);
        while (textWidth(h) > room && size > min * mm) {
          size -= 0.1 * mm;
          el.style.fontSize = `${size}px`;
        }
      };
      const alt = h.querySelector('.alt');
      if (alt) fit(alt, 4.2);
      fit(h, 6);
      h.dataset.over = textWidth(h) > room / 0.985 ? '1' : '';
    });
    // captions that would touch the "medium" line: shrink them a little
    document.querySelectorAll('.placard').forEach((p) => {
      const cap = p.querySelector('.cap');
      const med = p.querySelector('.medium');
      let size = parseFloat(getComputedStyle(cap).fontSize);
      while (cap.getBoundingClientRect().bottom > med.getBoundingClientRect().top - 1.4 * mm && size > 4 * mm) {
        size -= 0.1 * mm;
        cap.style.fontSize = `${size}px`;
      }
    });
  });
  // layout checks: nothing may overflow its box
  const issues = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('.placard').forEach((p, i) => {
      const cap = p.querySelector('.cap').getBoundingClientRect();
      const med = p.querySelector('.medium').getBoundingClientRect();
      const h2 = p.querySelector('h2');
      if (cap.bottom > med.top - 3) out.push(`card ${i + 1}: caption runs into the medium line`);
      if (h2.dataset.over) out.push(`card ${i + 1}: title too wide`);
      const m = p.querySelector('.medium');
      if (m.scrollWidth > m.clientWidth + 1) out.push(`card ${i + 1}: medium line clipped`);
    });
    const pg = document.querySelector('.page');
    if (pg.scrollHeight > pg.clientHeight + 1) out.push(`page content too tall by ${pg.scrollHeight - pg.clientHeight}px`);
    return out;
  });
  const pdf = path.join(OUT, `riding-the-wind-poster-${lang}.pdf`);
  await page.pdf({ path: pdf, width: '1189mm', height: '841mm', printBackground: true, preferCSSPageSize: true });
  if (wantPng) spawnSync('pdftoppm', ['-png', '-r', '50', '-singlefile', pdf, path.join(OUT, `poster-${lang}-preview`)]);
  console.log(`wrote ${pdf}  (${(fs.statSync(pdf).size / 1e6).toFixed(1)} MB)`);
  for (const s of issues) console.log(`  layout: ${s}`);
  for (const u of bad) console.log(`  failed request: ${u}`);
  await page.close();
}
await browser.close();
server.close();
