// Chrome Web Store images, step 2: frames the real screens from scripts/store-shots.mjs at the sizes the store asks
// for (screenshots 1280x800, small promo tile 440x280, marquee 1400x560). JPEG: the store refuses images with alpha.
//   bun scripts/store-shots.mjs && bun scripts/store-art.mjs
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer';

const DIR = resolve('release/chrome-web-store');
const RAW = join(DIR, 'raw');
mkdirSync(DIR, { recursive: true });
const url = (p) => pathToFileURL(resolve(p)).href;
const FONT = url('node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2');
const ICON = url('release/icon-512.png');

const BASE = `
@font-face { font-family: Geist; src: url('${FONT}') format('woff2'); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
html, body { width: 100%; height: 100%; }
body { font-family: Geist, system-ui, sans-serif; color: #15121f; background: #f7f7f9; overflow: hidden; position: relative; -webkit-font-smoothing: antialiased; }
.glow { position: absolute; inset: 0; background: radial-gradient(55% 70% at 88% 18%, #e3dbff 0%, transparent 70%), radial-gradient(40% 50% at 0% 100%, #efeaff 0%, transparent 70%); }
.brand { display: flex; align-items: center; gap: 12px; font-weight: 650; letter-spacing: -0.03em; }
.brand img { border-radius: 22%; }
h1 { font-weight: 650; letter-spacing: -0.045em; line-height: 1.04; }
p { color: #4b4659; line-height: 1.5; }
.shot { position: absolute; border-radius: 22px; overflow: hidden; background: #fff; box-shadow: 0 1px 0 rgb(255 255 255 / .9) inset, 0 0 0 1px rgb(30 20 70 / .07), 0 30px 70px -20px rgb(60 40 160 / .28); }
.shot img { display: block; width: 100%; }
`;

// Screenshots: a caption on the left, the real screen on the right.
const SHOTS = [
  { out: 'screenshot-1-send.jpg', raw: 'app-a.png', title: 'Send files of any size between your devices', text: 'Straight from this computer to your phone or another computer. No upload and no account.' },
  { out: 'screenshot-2-pick.jpg', raw: 'held.png', title: 'Pick files, tap Send', text: 'Files and folders go straight to the devices you chose.' },
  { out: 'screenshot-3-connect.jpg', raw: 'start.png', title: 'Connect with a code or a QR', text: 'Every device has its own code. Add it once and it stays connected.' },
  { out: 'screenshot-4-ask.jpg', raw: 'ask.png', title: 'New devices ask first', text: 'Nothing arrives from a device you have not accepted.' },
  { out: 'screenshot-5-popup.jpg', raw: 'popup.png', title: 'One click from your toolbar', text: 'Drop files on a device, or right-click a page, link or image to send it.', narrow: true },
];

const shotHtml = (s) => `<style>${BASE}</style>
<div class="glow"></div>
<div style="position:absolute;left:72px;top:0;bottom:0;width:380px;display:flex;flex-direction:column;justify-content:center;gap:22px">
  <div class="brand" style="font-size:22px"><img src="${ICON}" width="36" height="36">dropkiwi</div>
  <h1 style="font-size:46px">${s.title}</h1>
  <p style="font-size:19px;max-width:32ch">${s.text}</p>
</div>
${s.narrow
    ? `<div class="shot" style="left:640px;top:70px;width:380px"><img src="${url(join(RAW, s.raw))}"></div>`
    : `<div class="shot" style="left:500px;top:110px;width:860px"><img src="${url(join(RAW, s.raw))}"></div>`}`;

const tileHtml = `<style>${BASE}</style>
<div class="glow"></div>
<div style="position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:0 36px;gap:16px">
  <div class="brand" style="font-size:30px"><img src="${ICON}" width="54" height="54">dropkiwi</div>
  <h1 style="font-size:31px;max-width:13ch">Send files between your devices</h1>
</div>`;

const marqueeHtml = `<style>${BASE}</style>
<div class="glow"></div>
<div style="position:absolute;left:90px;top:0;bottom:0;width:520px;display:flex;flex-direction:column;justify-content:center;gap:24px">
  <div class="brand" style="font-size:28px"><img src="${ICON}" width="48" height="48">dropkiwi</div>
  <h1 style="font-size:58px">Send files between your devices</h1>
  <p style="font-size:21px;max-width:30ch">Any size, straight from one device to another. No upload and no account.</p>
</div>
<div class="shot" style="left:690px;top:80px;width:820px"><img src="${url(join(RAW, 'app-a.png'))}"></div>`;

const jobs = [
  ...SHOTS.map((s) => ({ out: s.out, w: 1280, h: 800, html: shotHtml(s), need: s.raw })),
  { out: 'promo-small-440x280.jpg', w: 440, h: 280, html: tileHtml },
  { out: 'promo-marquee-1400x560.jpg', w: 1400, h: 560, html: marqueeHtml, need: 'app-a.png' },
];

const browser = await puppeteer.launch({ headless: true, args: ['--allow-file-access-from-files'] });
try {
  for (const j of jobs) {
    if (j.need && !existsSync(join(RAW, j.need))) throw new Error(`missing ${j.need}: run scripts/store-shots.mjs first`);
    const page = await browser.newPage();
    await page.setViewport({ width: j.w, height: j.h, deviceScaleFactor: 1 });
    // A file page, so the local screens, icon and font can load.
    const frame = join(DIR, '.frame.html');
    writeFileSync(frame, `<!doctype html><html><head><meta charset="utf-8"></head><body>${j.html}</body></html>`);
    await page.goto(url(frame), { waitUntil: 'load' });
    rmSync(frame, { force: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(DIR, j.out), type: 'jpeg', quality: 92 });
    await page.close();
    console.log('wrote', j.out);
  }
} finally {
  await browser.close();
}
