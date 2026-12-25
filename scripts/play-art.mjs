// Google Play images. Renders the store graphics (feature graphic 1024x500, Android TV banner 1280x720), copies the icon,
// and turns the real app screens from the Flutter screenshot test into PNG screenshots without alpha (Play refuses alpha). Needs ffmpeg.
//   cd apps/flutter && STORE=1 flutter test test/shots_test.dart --name store && cd ../.. && bun scripts/play-art.mjs
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer';

const DIR = resolve('release/google-play');
const RAW = resolve('apps/flutter/build/store');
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
.brand { display: flex; align-items: center; gap: 14px; font-weight: 650; letter-spacing: -0.03em; }
.brand img { border-radius: 22%; }
h1 { font-weight: 650; letter-spacing: -0.045em; line-height: 1.04; }
p { color: #4b4659; line-height: 1.45; }
.shot { position: absolute; overflow: hidden; background: #fff; box-shadow: 0 0 0 1px rgb(30 20 70 / .08), 0 30px 70px -20px rgb(60 40 160 / .3); }
.shot img { display: block; width: 100%; }
`;

// Feature graphic: the message on the left, the real home screen on the right, cut by the bottom edge.
const feature = `<style>${BASE}</style>
<div class="glow"></div>
<div style="position:absolute;left:56px;top:0;bottom:0;width:520px;display:flex;flex-direction:column;justify-content:center;gap:22px">
  <div class="brand" style="font-size:34px"><img src="${ICON}" width="60" height="60">dropkiwi</div>
  <h1 style="font-size:58px">Send files between your devices</h1>
  <p style="font-size:24px;max-width:30ch">Phone, computer and TV. Any size, no upload, no account.</p>
</div>
<div class="shot" style="left:612px;top:40px;width:352px;border-radius:40px"><img src="${url(join(RAW, 'phone-1-home.png'))}"></div>`;

// Android TV banner: the logo and the name, large and centred, as the TV home screen shows it.
const banner = `<style>${BASE}</style>
<div class="glow"></div>
<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">
  <div class="brand" style="font-size:150px;gap:44px"><img src="${ICON}" width="250" height="250">dropkiwi</div>
</div>`;

const raws = existsSync(RAW) ? readdirSync(RAW).filter((f) => f.endsWith('.png')).sort() : [];
if (!raws.includes('phone-1-home.png')) throw new Error(`no app screens in ${RAW}: run the Flutter store screenshots first (see the top of this file)`);

const jobs = [
  // Drawn four times as large, then scaled down: sharper small text than drawing at this size.
  { out: 'feature-graphic-1024x500.png', w: 1024, h: 500, over: 4, html: feature },
  { out: 'tv-banner-1280x720.png', w: 1280, h: 720, over: 2, html: banner },
  // The screens as they are, only without alpha: phone 2160x3840, TV 3840x2160.
  ...raws.map((f) => {
    const tv = f.startsWith('tv-');
    const [w, h] = tv ? [3840, 2160] : [2160, 3840];
    return { out: f, w, h, html: `<style>${BASE}</style><img src="${url(join(RAW, f))}" width="${w}" height="${h}" style="display:block">` };
  }),
];

// The app icon, filled to the corners (512x512 PNG): Play rounds them itself and shows transparent ones black.
copyFileSync('release/play-icon-512.png', join(DIR, 'icon-512.png'));

const browser = await puppeteer.launch({ headless: true, args: ['--allow-file-access-from-files'] });
try {
  for (const j of jobs) {
    const page = await browser.newPage();
    await page.setViewport({ width: j.w, height: j.h, deviceScaleFactor: j.over ?? 1 });
    // A file page, so the local screens, icon and font can load.
    const frame = join(DIR, '.frame.html');
    writeFileSync(frame, `<!doctype html><html><head><meta charset="utf-8"></head><body>${j.html}</body></html>`);
    await page.goto(url(frame), { waitUntil: 'load' });
    rmSync(frame, { force: true });
    await page.evaluate(() => document.fonts.ready);
    const big = join(DIR, '.big.png');
    await page.screenshot({ path: big, type: 'png' });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', big, '-vf', `scale=${j.w}:${j.h}:flags=lanczos`, '-pix_fmt', 'rgb24', join(DIR, j.out)]);
    rmSync(big, { force: true });
    await page.close();
    console.log('wrote', j.out);
  }
} finally {
  await browser.close();
}
